// TxSniper MFF bridge. One file. Not operational until it is run inside Quantower
// against the account you select. This file does not connect a vendor and does
// not arm itself.
//
// Build (Quantower Algo, Visual Studio 2022 or later):
//   1. Install Quantower, then the "Quantower Algo (VS2022 and Later)" extension
//      (Visual Studio Marketplace: Quantower.quantoweralgoVS2022AndLater).
//   2. File -> New project -> search "Strategy" -> "One symbol strategy".
//      https://help.quantower.com/quantower/quantower-algo/simple-strategy
//   3. Replace the generated strategy .cs with this file. Do not add another source file.
//   4. The project must reference TradingPlatform.BusinessLayer.dll from the
//      Quantower install, for example
//      <Quantower>\TradingPlatform\v<version>\bin\TradingPlatform.BusinessLayer.dll
//      The Algo extension adds that reference. It is not a NuGet package.
//   5. Build (F6). The extension copies the strategy into Quantower's
//      Settings\Scripts\Strategies folder. Open Strategy Runner, pick
//      "TxSniper MFF Execution Bridge", set Account, Symbol (an MES contract),
//      BindAddress, Port, and SecretFile, then Run.
//   6. It listens for signed commands and places nothing until a signed arm.
//      SecretFile is a text file whose contents are the HMAC key. The key is
//      not a setting value and is not written to the log.
//
// API used from the official Quantower reference and examples:
//   https://api.quantower.com/docs/TradingPlatform.BusinessLayer.Core.html
//   https://api.quantower.com/docs/TradingPlatform.BusinessLayer.Strategy.html
//   https://help.quantower.com/quantower/quantower-algo/trading-operations
//   https://github.com/Quantower/QuantowerKB/blob/master/quantower-algo/access-to-trading-portfolio.md
//   https://github.com/Quantower/Examples/blob/master/Strategies/SimpleMACross.cs
//   https://github.com/Quantower/Examples/blob/master/Strategies/SetSlTpForOpenedPositionStrategy.cs
//   https://github.com/Quantower/Examples/blob/master/Integrations/OKExV5Vendor/OKExUtils.cs
//
// The entry's attached stop is the only stop this strategy places. An entry
// fill is held until that stop is working, for at most StopWorkingWindowMs.
// A stop is cancelled, and flat is reported, only after a seen position is
// gone, after the entry ends cancelled or refused with no trade, or after an
// explicit flatten whose close has left the account flat. Trading calls run
// on one pump thread. Event handlers only enqueue.

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using TradingPlatform.BusinessLayer;

namespace MffBridge
{
    public sealed class MffExecutionBridge : Strategy, ICurrentAccount, ICurrentSymbol
    {
        [InputParameter("Symbol", 0)]
        public Symbol CurrentSymbol { get; set; }

        [InputParameter("Account", 1)]
        public Account CurrentAccount { get; set; }

        [InputParameter("Bind address", 2)]
        public string BindAddress { get; set; }

        [InputParameter("Port", 3, 1, 65535, 1, 0)]
        public int Port { get; set; }

        [InputParameter("Secret file", 4)]
        public string SecretFile { get; set; }

        public override string[] MonitoringConnectionsIds =>
            new[] { this.CurrentSymbol?.ConnectionId, this.CurrentAccount?.ConnectionId };

        const int ReplaySeconds = 30;
        const int StopWorkingWindowMs = 2000;
        const double OneLot = 1d;

        enum EntryFinish
        {
            None,
            Filled,
            Cancelled,
            Refused
        }

        readonly object inboxLock = new object();
        readonly Queue<Action> inbox = new Queue<Action>();
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        readonly Queue<Dictionary<string, string>> outbound = new Queue<Dictionary<string, string>>();
        readonly HashSet<string> nonces = new HashSet<string>();
        readonly HashSet<string> seenOrderIds = new HashSet<string>();
        readonly HashSet<string> seenTradeIds = new HashSet<string>();

        TcpListener listener;
        Thread acceptThread;
        Thread pumpThread;
        Timer stopWindowTimer;
        Position watchedPosition;
        volatile bool running;
        bool armed;
        byte[] secret;
        string marketTypeId;
        string stopTypeId;
        string pendingLocalId;
        string pendingSignalId;
        Side pendingSide;
        double pendingStop;
        string entryOrderId;
        bool ackReported;
        bool entryFillHeld;
        bool entryFillReported;
        bool stopReported;
        bool stopWindowElapsed;
        bool unprotectedReported;
        bool flatReported;
        bool positionSeen;
        bool entryTradeSeen;
        bool flattenRequested;
        EntryFinish entryFinish;
        bool closedPnlKnown;
        double closedPnl;
        string entryFillId;
        double entryFillPrice;
        double entryFillQty;
        string exitFillId;

        public MffExecutionBridge()
        {
            this.Name = "TxSniper MFF Execution Bridge";
            this.Description = "Signed command bridge for an MFF Rapid EOD DLL $25K account. Starts disarmed.";
            this.BindAddress = "0.0.0.0";
            this.Port = 47721;
            this.SecretFile = "";
        }

        protected override void OnRun()
        {
            if (this.CurrentSymbol != null && this.CurrentSymbol.State == BusinessObjectState.Fake)
                this.CurrentSymbol = Core.Instance.GetSymbol(this.CurrentSymbol.CreateInfo());
            if (this.CurrentAccount != null && this.CurrentAccount.State == BusinessObjectState.Fake)
                this.CurrentAccount = Core.Instance.GetAccount(this.CurrentAccount.CreateInfo());

            if (this.CurrentSymbol == null || this.CurrentAccount == null)
            {
                this.Log("Symbol and account are required.", StrategyLoggingLevel.Error);
                return;
            }
            if (this.CurrentSymbol.ConnectionId != this.CurrentAccount.ConnectionId)
            {
                this.Log("Symbol and account are on different connections.", StrategyLoggingLevel.Error);
                return;
            }
            if (!IsMes(this.CurrentSymbol.Name))
            {
                this.Log("Symbol is not MES. This bridge places nothing.", StrategyLoggingLevel.Error);
                return;
            }

            this.marketTypeId = Core.Instance.OrderTypes
                .FirstOrDefault(x => x.ConnectionId == this.CurrentSymbol.ConnectionId && x.Behavior == OrderTypeBehavior.Market)?.Id;
            this.stopTypeId = Core.Instance.OrderTypes
                .FirstOrDefault(x => x.ConnectionId == this.CurrentSymbol.ConnectionId && x.Behavior == OrderTypeBehavior.Stop)?.Id;
            if (string.IsNullOrEmpty(this.marketTypeId) || string.IsNullOrEmpty(this.stopTypeId))
            {
                this.Log("The connection does not expose a market order type and a native stop order type.", StrategyLoggingLevel.Error);
                return;
            }

            try
            {
                this.secret = Encoding.UTF8.GetBytes(File.ReadAllText(this.SecretFile).Trim());
            }
            catch (Exception ex)
            {
                this.Log("Secret file cannot be read: " + ex.Message, StrategyLoggingLevel.Error);
                return;
            }
            if (this.secret.Length == 0)
            {
                this.Log("Secret file is empty.", StrategyLoggingLevel.Error);
                return;
            }

            this.armed = false;
            foreach (Order order in Core.Instance.Orders)
            {
                if (!string.IsNullOrEmpty(order.Id))
                    this.seenOrderIds.Add(order.Id);
            }

            this.running = true;
            this.pumpThread = new Thread(this.PumpLoop) { IsBackground = true, Name = "mff-bridge-pump" };
            this.pumpThread.Start();

            Core.PositionAdded += this.OnPositionAdded;
            Core.PositionRemoved += this.OnPositionRemoved;
            Core.TradeAdded += this.OnTradeAdded;
            Core.Instance.OrderAdded += this.OnOrderAdded;
            Core.Instance.OrderRemoved += this.OnOrderRemoved;

            IPAddress address;
            if (!IPAddress.TryParse(this.BindAddress, out address))
                address = IPAddress.Any;
            this.listener = new TcpListener(address, this.Port);
            this.listener.Start();
            this.acceptThread = new Thread(this.AcceptLoop) { IsBackground = true, Name = "mff-bridge" };
            this.acceptThread.Start();
            this.Log("Bridge listening. Disarmed. No orders will be placed until a signed arm.", StrategyLoggingLevel.Info);
        }

        protected override void OnStop()
        {
            this.running = false;
            this.armed = false;
            try { this.wake.Set(); } catch (ObjectDisposedException) { }
            try { this.listener?.Stop(); } catch (Exception) { }
            if (this.pumpThread != null && Thread.CurrentThread != this.pumpThread)
                this.pumpThread.Join(3000);
            this.CancelStopWindowLocked();
            this.UnwatchPositionLocked();
            Core.PositionAdded -= this.OnPositionAdded;
            Core.PositionRemoved -= this.OnPositionRemoved;
            Core.TradeAdded -= this.OnTradeAdded;
            Core.Instance.OrderAdded -= this.OnOrderAdded;
            Core.Instance.OrderRemoved -= this.OnOrderRemoved;
            base.OnStop();
        }

        // Quantower callbacks only enqueue. The pump thread is the only one that
        // calls PlaceOrder, Cancel, or Close, so a callback cannot block on work
        // the trading call is waiting to finish.
        void Post(Action action)
        {
            if (action == null)
                return;
            if (Thread.CurrentThread == this.pumpThread)
            {
                action();
                return;
            }
            lock (this.inboxLock)
                this.inbox.Enqueue(action);
            this.wake.Set();
        }

        void PumpLoop()
        {
            while (this.running)
            {
                this.wake.WaitOne(500);
                this.Drain();
            }
            this.Drain();
        }

        void Drain()
        {
            while (true)
            {
                Action action;
                lock (this.inboxLock)
                {
                    if (this.inbox.Count == 0)
                        return;
                    action = this.inbox.Dequeue();
                }
                try
                {
                    action();
                }
                catch (Exception ex)
                {
                    this.Log("Pump action failed: " + ex.Message, StrategyLoggingLevel.Error);
                }
            }
        }

        List<Dictionary<string, string>> RunOnPump(Func<List<Dictionary<string, string>>> work)
        {
            if (Thread.CurrentThread == this.pumpThread)
                return work();
            List<Dictionary<string, string>> replies = null;
            Exception error = null;
            var done = new ManualResetEventSlim(false);
            this.Post(() =>
            {
                try { replies = work(); }
                catch (Exception ex) { error = ex; }
                finally
                {
                    try { done.Set(); } catch (ObjectDisposedException) { }
                }
            });
            bool finished = done.WaitOne(5000);
            done.Dispose();
            if (!finished)
                return new List<Dictionary<string, string>> { new Dictionary<string, string> { { "op", "error" }, { "reason", "pump_timeout" } } };
            if (error != null)
                throw error;
            return replies ?? new List<Dictionary<string, string>>();
        }

        protected override void OnRemove()
        {
            this.OnStop();
        }

        void AcceptLoop()
        {
            while (this.running)
            {
                TcpClient client = null;
                try
                {
                    client = this.listener.AcceptTcpClient();
                    client.ReceiveTimeout = 5000;
                    client.SendTimeout = 5000;
                    using (client)
                    using (NetworkStream stream = client.GetStream())
                    using (var reader = new StreamReader(stream, Encoding.UTF8, false, 1024, true))
                    using (var writer = new StreamWriter(stream, new UTF8Encoding(false), 1024, true) { AutoFlush = true })
                    {
                        string line = reader.ReadLine();
                        Dictionary<string, string> request = this.Verify(line);
                        if (request == null)
                        {
                            writer.WriteLine(this.Sign(new Dictionary<string, string> { { "op", "error" }, { "reason", "bad_signature" } }));
                            writer.WriteLine(this.Sign(new Dictionary<string, string> { { "op", "end" } }));
                            continue;
                        }
                        List<Dictionary<string, string>> replies = this.Handle(request);
                        foreach (Dictionary<string, string> reply in replies)
                            writer.WriteLine(this.Sign(reply));
                        writer.WriteLine(this.Sign(new Dictionary<string, string> { { "op", "end" } }));
                    }
                }
                catch (SocketException)
                {
                    if (!this.running)
                        break;
                }
                catch (Exception ex)
                {
                    this.Log("Bridge client failed: " + ex.Message, StrategyLoggingLevel.Error);
                    try { client?.Close(); } catch (Exception) { }
                }
            }
        }

        List<Dictionary<string, string>> Handle(Dictionary<string, string> request)
        {
            return this.RunOnPump(() => this.HandleOnPump(request));
        }

        List<Dictionary<string, string>> HandleOnPump(Dictionary<string, string> request)
        {
            string op = Value(request, "op");
            var replies = new List<Dictionary<string, string>>();
            {
                if (op == "arm")
                {
                    this.armed = true;
                    replies.Add(new Dictionary<string, string> { { "op", "armed" } });
                }
                else if (op == "disarm")
                {
                    this.armed = false;
                    replies.Add(new Dictionary<string, string> { { "op", "disarmed" } });
                }
                else if (op == "poll")
                {
                    while (this.outbound.Count > 0)
                        replies.Add(this.outbound.Dequeue());
                }
                else if (op == "snapshot")
                {
                    replies.Add(this.SnapshotLocked());
                }
                else if (op == "entry")
                {
                    replies.Add(this.EntryLocked(request));
                    while (this.outbound.Count > 0)
                        replies.Add(this.outbound.Dequeue());
                }
                else if (op == "cancel")
                {
                    replies.Add(this.CancelLocked(request));
                }
                else if (op == "flatten")
                {
                    replies.Add(this.FlattenLocked());
                    while (this.outbound.Count > 0)
                        replies.Add(this.outbound.Dequeue());
                }
                else
                {
                    replies.Add(new Dictionary<string, string> { { "op", "error" }, { "reason", "unknown_op" } });
                }
            }
            return replies;
        }

        Dictionary<string, string> EntryLocked(Dictionary<string, string> request)
        {
            if (!this.armed)
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "disarmed" } };
            if (!IsMes(this.CurrentSymbol.Name))
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "symbol" } };

            string sideText = Value(request, "side");
            string qtyText = Value(request, "qty");
            string stopText = Value(request, "stop");
            string localId = Value(request, "local_id");
            string signalId = Value(request, "signal_id");
            if (sideText != "buy" && sideText != "sell")
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "side" } };
            if (qtyText != "1")
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "qty" } };
            if (string.IsNullOrEmpty(localId) || string.IsNullOrEmpty(signalId) || string.IsNullOrEmpty(stopText))
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "missing" } };
            if (this.pendingLocalId != null || !string.IsNullOrEmpty(this.entryOrderId))
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "working" } };

            double stopPrice;
            if (!double.TryParse(stopText, NumberStyles.Float, CultureInfo.InvariantCulture, out stopPrice))
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "stop" } };

            Position[] positions = this.OurPositions();
            if (positions.Length > 0)
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "position" } };
            if (positions.Sum(p => Math.Abs(p.Quantity)) > 0)
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "position" } };

            Side side = sideText == "buy" ? Side.Buy : Side.Sell;
            double reference = side == Side.Buy ? this.CurrentSymbol.Ask : this.CurrentSymbol.Bid;
            if (reference <= 0)
                reference = this.CurrentSymbol.Last;
            if (reference <= 0 || (side == Side.Buy && stopPrice >= reference) || (side == Side.Sell && stopPrice <= reference))
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "stop_side" } };

            double tick = this.CurrentSymbol.TickSize;
            if (tick <= 0)
                tick = this.CurrentSymbol.GetTickSize(reference);
            double offset = Math.Abs(reference - stopPrice);
            if (tick > 0)
                offset = Math.Round(offset / tick) * tick;
            if (offset <= 0)
                return new Dictionary<string, string> { { "op", "rejected" }, { "reason", "stop" } };

            this.pendingLocalId = localId;
            this.pendingSignalId = signalId;
            this.pendingSide = side;
            this.pendingStop = this.CurrentSymbol.RoundPriceToTickSize(stopPrice);
            this.entryOrderId = null;
            this.ackReported = false;
            this.entryFillHeld = false;
            this.entryFillReported = false;
            this.entryFillId = null;
            this.stopReported = false;
            this.stopWindowElapsed = false;
            this.unprotectedReported = false;
            this.flatReported = false;
            this.positionSeen = false;
            this.entryTradeSeen = false;
            this.flattenRequested = false;
            this.entryFinish = EntryFinish.None;
            this.closedPnlKnown = false;
            this.exitFillId = null;
            this.CancelStopWindowLocked();

            // GroupOrderType and the examples' LinkOCORequestParameters can group
            // orders so that one fill cancels the other. That would cancel this
            // stop when the entry fills, so the protective order stays the single
            // attached stop. Nothing here certifies that stop.
            TradingOperationResult result = Core.Instance.PlaceOrder(new PlaceOrderRequestParameters
            {
                Account = this.CurrentAccount,
                Symbol = this.CurrentSymbol,
                Side = side,
                Quantity = OneLot,
                OrderTypeId = this.marketTypeId,
                TimeInForce = TimeInForce.Day,
                Comment = localId,
                StopLoss = SlTpHolder.CreateSL(offset, PriceMeasurement.Offset)
            });
            if (result.Status == TradingOperationResultStatus.Failure)
            {
                this.pendingLocalId = null;
                this.pendingSignalId = null;
                this.entryOrderId = null;
                this.CancelStopWindowLocked();
                return new Dictionary<string, string>
                {
                    { "op", "rejected" },
                    { "reason", Safe(string.IsNullOrEmpty(result.Message) ? "place_failed" : result.Message) },
                    { "local_id", localId }
                };
            }
            this.BindNewOrdersLocked();
            return new Dictionary<string, string>
            {
                { "op", "accepted" },
                { "local_id", localId },
                { "signal_id", signalId }
            };
        }

        Dictionary<string, string> CancelLocked(Dictionary<string, string> request)
        {
            string localId = Value(request, "local_id");
            if (this.pendingLocalId != null && localId != this.pendingLocalId)
                return new Dictionary<string, string> { { "op", "error" }, { "reason", "local_id" } };
            int cancelled = 0;
            foreach (Order order in this.OurOrders())
            {
                if (!IsWorking(order) || this.IsKnownStop(order))
                    continue;
                TradingOperationResult result = order.Cancel();
                if (result.Status != TradingOperationResultStatus.Failure)
                    cancelled++;
            }
            return new Dictionary<string, string>
            {
                { "op", "cancel_sent" },
                { "local_id", localId ?? "" },
                { "count", cancelled.ToString(CultureInfo.InvariantCulture) }
            };
        }

        Dictionary<string, string> FlattenLocked()
        {
            this.flattenRequested = true;
            this.armed = false;
            this.CancelStopWindowLocked();
            Position[] positions = this.OurPositions();
            bool closeRefused = false;
            foreach (Position position in positions)
            {
                TradingOperationResult close = position.Close();
                if (close.Status == TradingOperationResultStatus.Failure)
                {
                    closeRefused = true;
                    this.Log("Close refused: " + close.Message, StrategyLoggingLevel.Trading);
                }
            }
            if (closeRefused || this.OurPositions().Length > 0)
                return new Dictionary<string, string> { { "op", "flatten_sent" } };
            if (this.FillOrPositionCanStillAppear())
            {
                this.CancelWorkingEntriesLocked();
                if (this.flatReported)
                    return new Dictionary<string, string> { { "op", "flatten_sent" } };
                Dictionary<string, string> pending = this.TryMakeFlatLocked();
                if (pending != null)
                    return pending;
                return new Dictionary<string, string> { { "op", "flatten_sent" } };
            }
            if (this.flatReported)
                return new Dictionary<string, string> { { "op", "flatten_sent" } };
            Dictionary<string, string> flat = this.TryMakeFlatLocked();
            if (flat != null)
                return flat;
            return new Dictionary<string, string> { { "op", "flatten_sent" } };
        }

        void CancelWorkingEntriesLocked()
        {
            foreach (Order order in this.OurOrders())
            {
                if (!IsWorking(order) || this.IsKnownStop(order))
                    continue;
                TradingOperationResult cancel = order.Cancel();
                if (cancel.Status == TradingOperationResultStatus.Failure)
                    this.Log("Entry cancel refused: " + cancel.Message, StrategyLoggingLevel.Trading);
            }
        }

        void OnOrderAdded(Order order)
        {
            this.Post(() => this.NoteOrderLocked(order));
        }

        void OnOrderRemoved(Order order)
        {
            this.Post(() =>
            {
                if (order == null || !this.Same(order.Account, order.Symbol))
                    return;
                if (this.IsOurEntryOrder(order))
                    this.NoteEntryFinished(order);
                this.TryReleaseEntryFillLocked();
                this.TryReportFlatLocked();
            });
        }

        bool IsOurEntryOrder(Order order)
        {
            if (order == null || string.IsNullOrEmpty(order.Id) || this.IsKnownStop(order))
                return false;
            if (!string.IsNullOrEmpty(this.entryOrderId))
                return order.Id == this.entryOrderId;
            if (this.pendingLocalId == null)
                return false;
            return order.Side == this.pendingSide && order.TotalQuantity == OneLot;
        }

        void NoteEntryFinished(Order order)
        {
            if (string.IsNullOrEmpty(this.entryOrderId))
                this.entryOrderId = order.Id;
            if (this.entryFinish != EntryFinish.None)
                return;
            if (order.Status == OrderStatus.Filled)
                this.entryFinish = EntryFinish.Filled;
            else if (order.Status == OrderStatus.Cancelled)
                this.entryFinish = EntryFinish.Cancelled;
            else if (order.Status == OrderStatus.Refused)
                this.entryFinish = EntryFinish.Refused;
        }

        void NoteOrderLocked(Order order)
        {
            if (order == null || string.IsNullOrEmpty(order.Id) || !this.seenOrderIds.Add(order.Id))
                return;
            if (!this.Same(order.Account, order.Symbol))
                return;
            if (this.IsKnownStop(order))
            {
                this.KeepOneStopLocked();
                this.TryReleaseEntryFillLocked();
                return;
            }
            if (order.Status == OrderStatus.Refused || order.Status == OrderStatus.Cancelled)
            {
                bool ours = this.pendingLocalId != null
                    && order.Side == this.pendingSide
                    && order.TotalQuantity == OneLot
                    && (string.IsNullOrEmpty(this.entryOrderId) || this.entryOrderId == order.Id);
                if (ours)
                    this.NoteEntryFinished(order);
                this.TryReportFlatLocked();
                return;
            }
            this.NoteEntryOrderLocked(order);
        }

        void NoteEntryOrderLocked(Order order)
        {
            if (order == null || this.pendingLocalId == null || this.IsKnownStop(order))
                return;
            if (order.Side != this.pendingSide || order.TotalQuantity != OneLot)
                return;
            if (!string.IsNullOrEmpty(this.entryOrderId) && this.entryOrderId != order.Id)
                return;
            this.entryOrderId = order.Id;
            if (this.ackReported)
                return;
            this.ackReported = true;
            this.outbound.Enqueue(new Dictionary<string, string>
            {
                { "op", "ack" },
                { "local_id", this.pendingLocalId },
                { "provider_order_id", Token(order.Id) },
                { "working", IsWorking(order) ? "1" : "0" }
            });
        }

        void OnPositionAdded(Position position)
        {
            this.Post(() =>
            {
                if (position == null || !this.Same(position.Account, position.Symbol))
                    return;
                this.positionSeen = true;
                if (this.flattenRequested)
                {
                    TradingOperationResult flattenClose = position.Close();
                    if (flattenClose.Status == TradingOperationResultStatus.Failure)
                        this.Log("Close refused: " + flattenClose.Message, StrategyLoggingLevel.Trading);
                    return;
                }
                if (Math.Abs(position.Quantity) != OneLot)
                {
                    TradingOperationResult close = position.Close();
                    if (close.Status == TradingOperationResultStatus.Failure)
                        this.Log("Refusing extra size. Close refused: " + close.Message, StrategyLoggingLevel.Trading);
                    return;
                }
                this.WatchPositionLocked(position);
                this.KeepOneStopLocked();
                if (this.stopWindowElapsed && this.FindWorkingStopLocked() == null)
                    this.CloseUnprotectedLocked();
                else
                    this.TryReleaseEntryFillLocked();
            });
        }

        void OnPositionUpdated(Position position)
        {
            this.Post(() =>
            {
                if (position == null || !this.Same(position.Account, position.Symbol))
                    return;
                if (Math.Abs(position.Quantity) != OneLot)
                    return;
                this.KeepOneStopLocked();
                this.TryReleaseEntryFillLocked();
            });
        }

        void OnTradeAdded(Trade trade)
        {
            this.Post(() =>
            {
                if (trade == null)
                    return;
                string tradeId = trade.Id;
                if (string.IsNullOrEmpty(tradeId) || !this.seenTradeIds.Add(tradeId))
                    return;
                if (this.pendingLocalId == null && string.IsNullOrEmpty(this.entryOrderId))
                    return;
                if (string.IsNullOrEmpty(this.entryOrderId))
                    this.AdoptEntryOrderLocked(trade.OrderId);
                if (!string.IsNullOrEmpty(this.entryOrderId) && trade.OrderId == this.entryOrderId)
                {
                    this.HoldEntryFillLocked(trade, tradeId);
                    return;
                }
                if (this.IsExitTradeLocked(trade))
                {
                    this.exitFillId = tradeId;
                    this.entryFillHeld = false;
                    this.CancelStopWindowLocked();
                    this.EnqueueExitFillLocked(trade, tradeId);
                }
            });
        }

        void AdoptEntryOrderLocked(string orderId)
        {
            if (!string.IsNullOrEmpty(this.entryOrderId) || string.IsNullOrEmpty(orderId) || this.pendingLocalId == null)
                return;
            Order order = null;
            foreach (Order candidate in Core.Instance.Orders)
            {
                if (candidate != null && candidate.Id == orderId)
                {
                    order = candidate;
                    break;
                }
            }
            if (order == null)
                order = Core.Instance.GetOrderById(orderId, this.CurrentAccount.ConnectionId);
            if (order == null || this.IsKnownStop(order))
                return;
            this.NoteEntryOrderLocked(order);
        }

        void HoldEntryFillLocked(Trade trade, string tradeId)
        {
            if (this.entryFillReported || this.unprotectedReported)
                return;
            this.entryTradeSeen = true;
            if (!this.entryFillHeld)
            {
                this.entryFillHeld = true;
                this.entryFillId = tradeId;
                this.entryFillPrice = trade.Price;
                this.entryFillQty = trade.Quantity;
            }
            this.TryReleaseEntryFillLocked();
        }

        bool IsExitTradeLocked(Trade trade)
        {
            if (trade == null || string.IsNullOrEmpty(this.entryOrderId))
                return false;
            if (!string.IsNullOrEmpty(trade.OrderId) && trade.OrderId == this.entryOrderId)
                return false;
            if (!string.IsNullOrEmpty(trade.OrderId))
            {
                foreach (Order order in this.OurOrders())
                {
                    if (order.Id == trade.OrderId)
                        return true;
                }
            }
            if (string.IsNullOrEmpty(trade.PositionId))
                return false;
            if (this.watchedPosition != null && this.watchedPosition.Id == trade.PositionId)
                return true;
            foreach (Position position in this.OurPositions())
            {
                if (position.Id == trade.PositionId)
                    return true;
            }
            return false;
        }

        void OnPositionRemoved(Position position)
        {
            this.Post(() =>
            {
                if (position == null || !this.Same(position.Account, position.Symbol) || this.flatReported)
                    return;
                this.positionSeen = true;
                if (this.watchedPosition == position)
                    this.UnwatchPositionLocked();
                if (position.NetPnL != null)
                {
                    this.closedPnlKnown = true;
                    this.closedPnl = position.NetPnL.Value;
                }
                this.TryReportFlatLocked();
            });
        }

        void TryReleaseEntryFillLocked()
        {
            if (!this.entryFillHeld || this.entryFillReported || this.unprotectedReported)
                return;
            this.KeepOneStopLocked();
            Order stop = this.FindWorkingStopLocked();
            if (stop != null)
            {
                this.CancelStopWindowLocked();
                this.EnqueueStopLocked(stop);
                this.EnqueueEntryFillLocked(stop);
                return;
            }
            if (this.stopWindowElapsed)
            {
                this.CloseUnprotectedLocked();
                return;
            }
            this.ArmStopWindowLocked();
        }

        void EnqueueStopLocked(Order order)
        {
            if (this.stopReported || !IsWorking(order))
                return;
            this.stopReported = true;
            double price = order.TriggerPrice != 0 ? order.TriggerPrice : order.Price;
            this.outbound.Enqueue(new Dictionary<string, string>
            {
                { "op", "stop" },
                { "local_id", this.pendingLocalId ?? "" },
                { "stop_id", Token(order.Id) },
                { "stop_price", Num(price) },
                { "verified", "1" }
            });
        }

        void EnqueueExitFillLocked(Trade trade, string tradeId)
        {
            if (trade == null || string.IsNullOrEmpty(this.pendingLocalId) || string.IsNullOrEmpty(tradeId))
                return;
            var exit = new Dictionary<string, string>
            {
                { "op", "exit" },
                { "local_id", this.pendingLocalId },
                { "fill_id", Token(tradeId) },
                { "price", Num(trade.Price) },
                { "qty", Num(trade.Quantity) }
            };
            if (!string.IsNullOrEmpty(trade.OrderId))
                exit["order_id"] = Token(trade.OrderId);
            this.outbound.Enqueue(exit);
        }

        void EnqueueEntryFillLocked(Order stop)
        {
            if (this.entryFillReported || !this.entryFillHeld || !IsWorking(stop))
                return;
            this.entryFillReported = true;
            this.entryFillHeld = false;
            this.outbound.Enqueue(new Dictionary<string, string>
            {
                { "op", "fill" },
                { "local_id", this.pendingLocalId ?? "" },
                { "fill_id", Token(this.entryFillId ?? "") },
                { "order_id", Token(this.entryOrderId ?? "") },
                { "price", Num(this.entryFillPrice) },
                { "qty", Num(this.entryFillQty) },
                { "stop_id", Token(stop.Id) }
            });
        }

        void CloseUnprotectedLocked()
        {
            if (this.unprotectedReported || this.entryFillReported || !string.IsNullOrEmpty(this.exitFillId))
                return;
            Position[] positions = this.OurPositions();
            if (positions.Length == 0)
                return;
            this.unprotectedReported = true;
            this.entryFillHeld = false;
            this.armed = false;
            this.CancelStopWindowLocked();
            this.outbound.Enqueue(new Dictionary<string, string>
            {
                { "op", "unprotected" },
                { "local_id", this.pendingLocalId ?? "" },
                { "fill_id", Token(this.entryFillId ?? "") }
            });
            foreach (Position position in positions)
            {
                TradingOperationResult close = position.Close();
                if (close.Status == TradingOperationResultStatus.Failure)
                    this.Log("No working stop. Close refused: " + close.Message, StrategyLoggingLevel.Trading);
            }
        }

        void ArmStopWindowLocked()
        {
            if (this.stopWindowTimer != null || this.stopWindowElapsed || !this.entryFillHeld)
                return;
            this.stopWindowTimer = new Timer(this.OnStopWindow, null, StopWorkingWindowMs, Timeout.Infinite);
        }

        void OnStopWindow(object state)
        {
            this.Post(() =>
            {
                if (this.stopWindowTimer != null)
                {
                    this.stopWindowTimer.Dispose();
                    this.stopWindowTimer = null;
                }
                this.stopWindowElapsed = true;
                this.TryReleaseEntryFillLocked();
            });
        }

        void CancelStopWindowLocked()
        {
            if (this.stopWindowTimer == null)
                return;
            this.stopWindowTimer.Dispose();
            this.stopWindowTimer = null;
        }

        void KeepOneStopLocked()
        {
            List<Order> working = this.WorkingStopsLocked();
            if (working.Count <= 1)
                return;
            Order keep = null;
            foreach (Position position in this.OurPositions())
            {
                Order linked = position.StopLoss;
                if (linked != null && working.Any(o => o.Id == linked.Id))
                {
                    keep = linked;
                    break;
                }
            }
            if (keep == null && this.watchedPosition != null && this.watchedPosition.StopLoss != null)
            {
                Order linked = this.watchedPosition.StopLoss;
                if (working.Any(o => o.Id == linked.Id))
                    keep = linked;
            }
            if (keep == null)
                keep = working[0];
            foreach (Order order in working)
            {
                if (order.Id == keep.Id)
                    continue;
                TradingOperationResult cancel = order.Cancel();
                if (cancel.Status == TradingOperationResultStatus.Failure)
                    this.Log("Duplicate stop cancel refused: " + cancel.Message, StrategyLoggingLevel.Trading);
            }
        }

        void CancelWorkingStopsLocked()
        {
            foreach (Order order in this.WorkingStopsLocked())
            {
                TradingOperationResult cancel = order.Cancel();
                if (cancel.Status == TradingOperationResultStatus.Failure)
                    this.Log("Stop cancel refused: " + cancel.Message, StrategyLoggingLevel.Trading);
            }
        }

        List<Order> WorkingStopsLocked()
        {
            var found = new List<Order>();
            foreach (Order order in this.OurOrders())
            {
                if (this.IsKnownStop(order) && IsWorking(order))
                    found.Add(order);
            }
            foreach (Position position in this.OurPositions())
                this.AddWorkingStopLocked(found, position.StopLoss);
            if (this.watchedPosition != null)
                this.AddWorkingStopLocked(found, this.watchedPosition.StopLoss);
            return found;
        }

        void AddWorkingStopLocked(List<Order> found, Order order)
        {
            if (!IsWorking(order) || found.Any(o => o.Id == order.Id))
                return;
            found.Add(order);
        }

        Order FindWorkingStopLocked()
        {
            List<Order> working = this.WorkingStopsLocked();
            if (working.Count == 0)
                return null;
            foreach (Position position in this.OurPositions())
            {
                if (position.StopLoss == null)
                    continue;
                Order linked = working.FirstOrDefault(o => o.Id == position.StopLoss.Id);
                if (linked != null)
                    return linked;
            }
            if (this.watchedPosition != null && this.watchedPosition.StopLoss != null)
            {
                Order linked = working.FirstOrDefault(o => o.Id == this.watchedPosition.StopLoss.Id);
                if (linked != null)
                    return linked;
            }
            return working[0];
        }

        static bool IsWorking(Order order)
        {
            if (order == null || string.IsNullOrEmpty(order.Id))
                return false;
            // Filled, Cancelled, and Refused are the terminal statuses used by the
            // official OKEx vendor sample. Anything else still on the book is working.
            OrderStatus status = order.Status;
            return status != OrderStatus.Filled
                && status != OrderStatus.Cancelled
                && status != OrderStatus.Refused;
        }

        bool IsStop(Order order)
        {
            if (order == null)
                return false;
            if (order.OrderType != null && order.OrderType.Behavior == OrderTypeBehavior.Stop)
                return true;
            return !string.IsNullOrEmpty(this.stopTypeId) && order.OrderTypeId == this.stopTypeId;
        }

        void BindNewOrdersLocked()
        {
            foreach (Order order in Core.Instance.Orders)
                this.NoteOrderLocked(order);
        }

        bool IsKnownStop(Order order)
        {
            if (order == null || string.IsNullOrEmpty(order.Id))
                return false;
            if (this.IsStop(order))
                return true;
            foreach (Position position in this.OurPositions())
            {
                if (position.StopLoss != null && position.StopLoss.Id == order.Id)
                    return true;
            }
            return this.watchedPosition != null
                && this.watchedPosition.StopLoss != null
                && this.watchedPosition.StopLoss.Id == order.Id;
        }

        void TryReportFlatLocked()
        {
            Dictionary<string, string> flat = this.TryMakeFlatLocked();
            if (flat != null)
                this.outbound.Enqueue(flat);
        }

        bool FillOrPositionCanStillAppear()
        {
            if (this.OurPositions().Length > 0)
                return true;
            if (this.positionSeen)
                return false;
            if (this.entryTradeSeen || this.entryFinish == EntryFinish.Filled)
                return true;
            if (this.entryFinish == EntryFinish.Cancelled || this.entryFinish == EntryFinish.Refused)
                return false;
            return this.pendingLocalId != null || !string.IsNullOrEmpty(this.entryOrderId);
        }

        bool FlatRulesMet()
        {
            if (this.OurPositions().Length > 0 || this.FillOrPositionCanStillAppear())
                return false;
            if (this.positionSeen)
                return true;
            if (!this.entryTradeSeen && (this.entryFinish == EntryFinish.Cancelled || this.entryFinish == EntryFinish.Refused))
                return true;
            return this.flattenRequested;
        }

        Dictionary<string, string> TryMakeFlatLocked()
        {
            if (this.flatReported || !this.FlatRulesMet())
                return null;
            this.CancelWorkingStopsLocked();
            if (this.AnyWorkingOrderLocked())
                return null;
            this.flatReported = true;
            var flat = new Dictionary<string, string>
            {
                { "op", "flat" },
                { "confirmed", "1" },
                { "pnl_reported", "0" }
            };
            if (!string.IsNullOrEmpty(this.pendingLocalId))
                flat["local_id"] = this.pendingLocalId;
            if (!string.IsNullOrEmpty(this.exitFillId))
                flat["exit_fill_id"] = Token(this.exitFillId);
            if (this.closedPnlKnown)
            {
                flat["pnl"] = Num(this.closedPnl);
                flat["pnl_reported"] = "1";
            }
            this.ClearExposureLocked();
            return flat;
        }

        bool AnyWorkingOrderLocked()
        {
            foreach (Order order in this.OurOrders())
            {
                if (IsWorking(order))
                    return true;
            }
            return this.FindWorkingStopLocked() != null;
        }

        void WatchPositionLocked(Position position)
        {
            if (position == null || this.watchedPosition == position)
                return;
            this.UnwatchPositionLocked();
            this.watchedPosition = position;
            position.Updated += this.OnPositionUpdated;
        }

        void UnwatchPositionLocked()
        {
            if (this.watchedPosition == null)
                return;
            this.watchedPosition.Updated -= this.OnPositionUpdated;
            this.watchedPosition = null;
        }

        Dictionary<string, string> SnapshotLocked()
        {
            Position[] positions = this.OurPositions();
            Order[] orders = this.OurOrders();
            Order stop = this.FindWorkingStopLocked();
            bool connected = this.ConnectionIsUp();
            bool workingOrder = orders.Any(o => IsWorking(o) && !this.IsKnownStop(o));
            bool workingStop = stop != null;
            var fields = new Dictionary<string, string>
            {
                { "op", "snapshot" },
                { "positions", positions.Length > 0 ? "1" : "0" },
                { "working", workingOrder ? "1" : "0" },
                { "connected", connected ? "1" : "0" },
                { "quote_epoch", this.QuoteEpoch().ToString(CultureInfo.InvariantCulture) },
                { "provider_flat", (positions.Length == 0 && !workingOrder && !workingStop && !this.FillOrPositionCanStillAppear()) ? "1" : "0" },
                { "provider_order_id", Token(this.entryOrderId ?? "") },
                { "stop_id", stop == null ? "" : Token(stop.Id) },
                { "pnl_reported", "0" },
                { "pnl", "0" }
            };
            if (positions.Length == 1 && positions[0].NetPnL != null)
            {
                fields["pnl"] = Num(positions[0].NetPnL.Value);
                fields["pnl_reported"] = "1";
            }
            if (positions.Length == 1)
            {
                fields["position_side"] = positions[0].Side == Side.Buy ? "buy" : "sell";
                fields["position_qty"] = Num(positions[0].Quantity);
                fields["last_price"] = Num(positions[0].CurrentPrice);
            }
            else if (this.CurrentSymbol.Last > 0)
            {
                fields["last_price"] = Num(this.CurrentSymbol.Last);
            }
            return fields;
        }

        bool ConnectionIsUp()
        {
            // Core.Instance.Connections is a ConnectionsManager. The official portfolio
            // article iterates its Connected collection; the manager itself is not enumerated.
            string id = this.CurrentAccount.ConnectionId;
            foreach (Connection connection in Core.Instance.Connections.Connected)
            {
                if (connection.Id == id)
                    return true;
            }
            return false;
        }

        long QuoteEpoch()
        {
            DateTime stamp = this.CurrentSymbol.QuoteDateTime;
            if (stamp.Year < 2000)
                return 0;
            DateTime utc = stamp.Kind == DateTimeKind.Local ? stamp.ToUniversalTime() : DateTime.SpecifyKind(stamp, DateTimeKind.Utc);
            return new DateTimeOffset(utc).ToUnixTimeSeconds();
        }

        Position[] OurPositions()
        {
            return Core.Instance.Positions.Where(p => this.Same(p.Account, p.Symbol)).ToArray();
        }

        Order[] OurOrders()
        {
            return Core.Instance.Orders.Where(o => this.Same(o.Account, o.Symbol)).ToArray();
        }

        bool Same(Account account, Symbol symbol)
        {
            return account != null && symbol != null && account.Id == this.CurrentAccount.Id && symbol.Id == this.CurrentSymbol.Id;
        }

        void ClearExposureLocked()
        {
            this.CancelStopWindowLocked();
            this.UnwatchPositionLocked();
            this.pendingLocalId = null;
            this.pendingSignalId = null;
            this.entryOrderId = null;
            this.ackReported = false;
            this.entryFillHeld = false;
            this.entryFillReported = false;
            this.entryFillId = null;
            this.stopReported = false;
            this.stopWindowElapsed = false;
            this.unprotectedReported = false;
            this.exitFillId = null;
            this.closedPnlKnown = false;
            this.positionSeen = false;
            this.entryTradeSeen = false;
            this.flattenRequested = false;
            this.entryFinish = EntryFinish.None;
        }

        static bool IsMes(string name)
        {
            if (string.IsNullOrEmpty(name) || name.Length < 3)
                return false;
            if (!name.StartsWith("MES", StringComparison.OrdinalIgnoreCase))
                return false;
            if (name.Length == 3)
                return true;
            char mark = name[3];
            if (mark == ' ' || mark == ':' || mark == '.')
                return true;
            const string months = "FGHJKMNQUVXZ";
            if (months.IndexOf(char.ToUpperInvariant(mark)) < 0)
                return false;
            for (int i = 4; i < name.Length; i++)
            {
                if (!char.IsDigit(name[i]))
                    return false;
            }
            return name.Length > 4;
        }

        Dictionary<string, string> Verify(string line)
        {
            if (string.IsNullOrWhiteSpace(line))
                return null;
            Dictionary<string, string> fields = Parse(line);
            if (fields == null || !fields.ContainsKey("sig") || !fields.ContainsKey("ts") || !fields.ContainsKey("nonce"))
                return null;
            string sig = fields["sig"];
            fields.Remove("sig");
            string expected = Hex(this.secret, Canonical(fields));
            byte[] got;
            byte[] need;
            try
            {
                got = Convert.FromHexString(sig);
                need = Convert.FromHexString(expected);
            }
            catch (FormatException)
            {
                return null;
            }
            if (!CryptographicOperations.FixedTimeEquals(got, need))
                return null;
            long ts;
            if (!long.TryParse(fields["ts"], out ts))
                return null;
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            if (Math.Abs(now - ts) > ReplaySeconds)
                return null;
            if (!this.nonces.Add(fields["nonce"]))
                return null;
            return fields;
        }

        string Sign(Dictionary<string, string> fields)
        {
            var copy = new Dictionary<string, string>(fields)
            {
                ["ts"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture),
                ["nonce"] = Guid.NewGuid().ToString("N")
            };
            copy["sig"] = Hex(this.secret, Canonical(copy));
            return string.Join(" ", copy.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => p.Key + "=" + p.Value));
        }

        static string Canonical(Dictionary<string, string> fields)
        {
            return string.Join("\n", fields.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => p.Key + "=" + p.Value));
        }

        static string Hex(byte[] key, string text)
        {
            using (var hmac = new HMACSHA256(key))
            {
                byte[] hash = hmac.ComputeHash(Encoding.UTF8.GetBytes(text));
                var builder = new StringBuilder(hash.Length * 2);
                foreach (byte b in hash)
                    builder.Append(b.ToString("x2"));
                return builder.ToString();
            }
        }

        static Dictionary<string, string> Parse(string line)
        {
            var fields = new Dictionary<string, string>();
            foreach (string part in line.Split(' '))
            {
                int cut = part.IndexOf('=');
                if (cut <= 0)
                    return null;
                string key = part.Substring(0, cut);
                string value = part.Substring(cut + 1);
                if (!SafeKey(key) || !SafeValue(value))
                    return null;
                fields[key] = value;
            }
            return fields;
        }

        static bool SafeKey(string key)
        {
            if (string.IsNullOrEmpty(key))
                return false;
            foreach (char c in key)
            {
                if (!char.IsLetterOrDigit(c) && c != '_')
                    return false;
            }
            return true;
        }

        static bool SafeValue(string value)
        {
            foreach (char c in value)
            {
                if (!(char.IsLetterOrDigit(c) || c == '_' || c == '.' || c == '=' || c == '+' || c == '-'))
                    return false;
            }
            return true;
        }

        static string Value(Dictionary<string, string> fields, string key)
        {
            string value;
            return fields.TryGetValue(key, out value) ? value : "";
        }

        static string Num(double value)
        {
            return value.ToString("0.########", CultureInfo.InvariantCulture);
        }

        static string Token(string raw)
        {
            if (string.IsNullOrEmpty(raw))
                return "";
            if (SafeValue(raw))
                return raw;
            var builder = new StringBuilder("h");
            foreach (char c in raw)
                builder.Append(((int)c).ToString("x4"));
            return builder.ToString();
        }

        static string Safe(string raw)
        {
            var builder = new StringBuilder();
            foreach (char c in raw)
            {
                if (char.IsLetterOrDigit(c) || c == '_' || c == '.' || c == '+' || c == '-')
                    builder.Append(c);
            }
            return builder.Length == 0 ? "error" : builder.ToString();
        }
    }
}
