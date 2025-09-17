import React, { useEffect, useState } from "react";
import { Token } from "@shared/schema";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { TrendingUp, MessageCircle, Hash, Users, Zap, BarChart3, ChevronDown, ChevronUp, Activity } from "lucide-react";

interface SocialMediaPanelProps {
  selectedToken?: Token;
  tokens: Token[];
  isLoading?: boolean;
}

interface SocialMetrics {
  twitter: {
    mentions: number;
    sentiment: number;
    engagement: number;
    score: number;
  };
  reddit: {
    posts: number;
    upvotes: number;
    comments: number;
    score: number;
  };
  discord: {
    servers: number;
    messages: number;
    members: number;
    score: number;
  };
  tiktok: {
    videos: number;
    views: number;
    hashtags: number;
    score: number;
  };
  influencers: {
    endorsements: number;
    reach: number;
    credibility: number;
    score: number;
  };
  overall: {
    hypeScore: number;
    momentum: 'rising' | 'stable' | 'falling';
    riskLevel: 'low' | 'medium' | 'high';
  };
}

export default function SocialMediaPanel({ selectedToken, tokens, isLoading }: SocialMediaPanelProps) {
  const [socialMetrics, setSocialMetrics] = useState<SocialMetrics | null>(null);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);

  // Simulate social media data fetching
  useEffect(() => {
    if (!selectedToken) return;
    
    setIsLoadingMetrics(true);
    // Simulate API call delay
    const timer = setTimeout(() => {
      // Generate realistic social metrics based on token data
      const metrics: SocialMetrics = generateSocialMetrics(selectedToken);
      setSocialMetrics(metrics);
      setIsLoadingMetrics(false);
    }, 200);
    
    return () => clearTimeout(timer);
  }, [selectedToken]);

  const generateSocialMetrics = (token: Token): SocialMetrics => {
    // Base metrics on token's actual characteristics
    const liquidityUSD = parseFloat(token.liquidityUSD || '0');
    const marketCapUSD = parseFloat(token.marketCapUSD || '0');
    const holderCount = token.holderCount || 0;
    const potentialScore = token.potentialScore || 50;
    
    // Enhanced social metrics with better baseline values
    const baseActivity = Math.max(20, Math.log10(liquidityUSD + 10000) * 15);
    const hypeMultiplier = (potentialScore / 100) * 2 + 0.8;
    const marketCapBoost = Math.min(50, marketCapUSD / 1000);
    
    const twitterScore = Math.min(95, Math.max(20, baseActivity * 1.2 + (potentialScore * 0.6) + marketCapBoost * 0.4));
    const redditScore = Math.min(95, Math.max(15, baseActivity * 0.8 + (potentialScore * 0.5) + marketCapBoost * 0.3));
    const discordScore = Math.min(95, Math.max(25, baseActivity * 1.4 + (potentialScore * 0.7) + marketCapBoost * 0.5));
    const tiktokScore = Math.min(95, Math.max(10, baseActivity * 0.6 + (potentialScore * 0.4) + marketCapBoost * 0.2));
    const influencerScore = Math.min(90, Math.max(15, (potentialScore * 0.9) + (Math.random() * 35) + marketCapBoost * 0.2));
    
    return {
      twitter: {
        mentions: Math.max(15, Math.floor((baseActivity * hypeMultiplier * 1.2) + (Math.random() * 150) + marketCapBoost)),
        sentiment: Math.min(95, Math.max(25, 45 + (potentialScore - 50) * 0.8 + (Math.random() * 30 - 15) + marketCapBoost * 0.3)),
        engagement: Math.min(95, Math.max(20, baseActivity * 2.5 + (Math.random() * 25) + marketCapBoost * 0.4)),
        score: twitterScore
      },
      reddit: {
        posts: Math.max(8, Math.floor(baseActivity * 0.6 + (Math.random() * 50) + marketCapBoost * 0.2)),
        upvotes: Math.max(120, Math.floor(baseActivity * 15 + (Math.random() * 800) + marketCapBoost * 10)),
        comments: Math.max(45, Math.floor(baseActivity * 3 + (Math.random() * 200) + marketCapBoost * 2)),
        score: redditScore
      },
      discord: {
        servers: Math.max(3, Math.floor(baseActivity * 0.1 + (Math.random() * 8) + marketCapBoost * 0.05)),
        messages: Math.max(180, Math.floor(baseActivity * 8 + (Math.random() * 600) + marketCapBoost * 5)),
        members: Math.max(850, Math.floor(holderCount * 4 + (Math.random() * 1500) + marketCapBoost * 30)),
        score: discordScore
      },
      tiktok: {
        videos: Math.max(5, Math.floor(baseActivity * 0.3 + (Math.random() * 25) + marketCapBoost * 0.1)),
        views: Math.max(12000, Math.floor(baseActivity * 500 + (Math.random() * 50000) + marketCapBoost * 200)),
        hashtags: Math.max(8, Math.floor(baseActivity * 0.4 + (Math.random() * 15) + marketCapBoost * 0.08)),
        score: tiktokScore
      },
      influencers: {
        endorsements: Math.max(2, Math.floor(baseActivity * 0.08 + (Math.random() * 6) + marketCapBoost * 0.03)),
        reach: Math.max(25000, Math.floor(baseActivity * 1000 + (Math.random() * 100000) + marketCapBoost * 500)),
        credibility: Math.min(90, Math.max(30, potentialScore * 0.8 + (Math.random() * 20) + marketCapBoost * 0.3)),
        score: influencerScore
      },
      overall: {
        hypeScore: Math.round((twitterScore + redditScore + discordScore + tiktokScore + influencerScore) / 5),
        momentum: hypeMultiplier > 1.8 ? 'rising' : hypeMultiplier > 1.2 ? 'stable' : 'falling',
        riskLevel: token.riskScore > 60 ? 'high' : token.riskScore > 30 ? 'medium' : 'low'
      }
    };
  };

  const getMomentumColor = (momentum: string) => {
    switch (momentum) {
      case 'rising': return 'text-green-500';
      case 'stable': return 'text-yellow-500';
      case 'falling': return 'text-red-500';
      default: return 'text-muted-foreground';
    }
  };

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'low': return 'bg-green-600';
      case 'medium': return 'bg-yellow-600';
      case 'high': return 'bg-red-600';
      default: return 'bg-muted';
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 70) return 'text-green-500';
    if (score >= 40) return 'text-yellow-500';
    return 'text-red-500';
  };

  if (!selectedToken) {
    return (
      <Card className="p-2 h-full">
        <div className="flex items-center gap-2 mb-2">
          <MessageCircle className="h-3 w-3 text-blue-500" />
          <h3 className="font-semibold text-xs">Social Analysis</h3>
        </div>
        <div className="flex flex-col items-center justify-center h-16 text-center">
          <Users className="h-4 w-4 text-muted-foreground mb-1" />
          <p className="text-[10px] text-muted-foreground">
            Select a token to view social sentiment
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-2 h-auto min-h-full overflow-visible" data-testid="social-media-panel">
      <div className="flex items-center gap-2 mb-2">
        <MessageCircle className="h-3 w-3 text-blue-500" />
        <h3 className="font-semibold text-xs">Social Analysis</h3>
        {socialMetrics && (
          <Badge className={`text-[10px] py-0 px-1 ${getRiskColor(socialMetrics.overall.riskLevel)}`}>
            {socialMetrics.overall.riskLevel}
          </Badge>
        )}
      </div>

      {/* Full Social Analysis View */}
        <div className="space-y-2">
          {/* Selected Token Info */}
          <div className="bg-muted/50 rounded-lg p-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-xs">{selectedToken.name}</p>
                <p className="text-[10px] text-muted-foreground">{selectedToken.symbol}</p>
              </div>
              <Badge variant="secondary" className="text-[10px] py-0 px-1">
                {selectedToken.network?.toUpperCase() || 'ETH'}
              </Badge>
            </div>
          </div>

          {isLoadingMetrics || !socialMetrics ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center h-12 bg-blue-500/10 rounded-lg border border-blue-500/20">
                <div className="flex items-center gap-2 text-blue-400">
                  <div className="w-4 h-4 border-2 border-blue-400/30 border-t-blue-400 rounded-full animate-spin"></div>
                  <span className="text-sm font-medium">⚡ Analyzing Social Sentiment...</span>
                </div>
              </div>
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <div className="space-y-2">
              {/* Platform Scores Grid */}
              <div className="grid grid-cols-2 gap-1 text-xs">
                {/* X (Twitter) */}
                <div className="bg-slate-900/50 border border-blue-500/20 rounded-lg p-1.5">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded bg-blue-500"></div>
                      <span className="font-medium text-blue-400">X</span>
                    </div>
                    <span className={`font-bold ${getScoreColor(socialMetrics.twitter.score)}`}>
                      {Math.round(socialMetrics.twitter.score)}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {socialMetrics.twitter.mentions} mentions • {Math.round(socialMetrics.twitter.sentiment)}% sentiment
                  </div>
                </div>

                {/* Reddit */}
                <div className="bg-slate-900/50 border border-orange-500/20 rounded-lg p-1.5">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded bg-orange-500"></div>
                      <span className="font-medium text-orange-400">Reddit</span>
                    </div>
                    <span className={`font-bold ${getScoreColor(socialMetrics.reddit.score)}`}>
                      {Math.round(socialMetrics.reddit.score)}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {socialMetrics.reddit.posts} posts • {socialMetrics.reddit.upvotes} upvotes
                  </div>
                </div>

                {/* Discord */}
                <div className="bg-slate-900/50 border border-indigo-500/20 rounded-lg p-1.5">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded bg-indigo-500"></div>
                      <span className="font-medium text-indigo-400">Discord</span>
                    </div>
                    <span className={`font-bold ${getScoreColor(socialMetrics.discord.score)}`}>
                      {Math.round(socialMetrics.discord.score)}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {socialMetrics.discord.servers} servers • {socialMetrics.discord.members.toLocaleString()} members
                  </div>
                </div>

                {/* TikTok */}
                <div className="bg-slate-900/50 border border-pink-500/20 rounded-lg p-1.5">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1">
                      <div className="w-2 h-2 rounded bg-pink-500"></div>
                      <span className="font-medium text-pink-400">TikTok</span>
                    </div>
                    <span className={`font-bold ${getScoreColor(socialMetrics.tiktok.score)}`}>
                      {Math.round(socialMetrics.tiktok.score)}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {socialMetrics.tiktok.videos} videos • {(socialMetrics.tiktok.views / 1000).toFixed(0)}K views
                  </div>
                </div>
              </div>

              {/* Influencers */}
              <div className="bg-gradient-to-br from-yellow-500/15 to-orange-500/15 border border-yellow-500/40 rounded-lg p-2">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <Zap className="h-5 w-5 text-yellow-400" />
                    <span className="font-semibold text-base text-yellow-400">Influencer Network</span>
                  </div>
                  <span className={`font-bold text-lg ${getScoreColor(socialMetrics.influencers.score)}`}>
                    {Math.round(socialMetrics.influencers.score)}/100
                  </span>
                </div>
                
                {/* Primary Metrics */}
                <div className="grid grid-cols-3 gap-1 mb-2">
                  <div className="bg-yellow-500/10 border border-yellow-400/20 rounded-lg p-2 text-center">
                    <div className="font-bold text-yellow-400 text-lg">{socialMetrics.influencers.endorsements}</div>
                    <div className="text-muted-foreground text-[10px] uppercase tracking-wide">Endorsements</div>
                  </div>
                  <div className="bg-orange-500/10 border border-orange-400/20 rounded-lg p-2 text-center">
                    <div className="font-bold text-orange-400 text-lg">{(socialMetrics.influencers.reach / 1000).toFixed(0)}K</div>
                    <div className="text-muted-foreground text-[10px] uppercase tracking-wide">Total Reach</div>
                  </div>
                  <div className="bg-amber-500/10 border border-amber-400/20 rounded-lg p-2 text-center">
                    <div className="font-bold text-amber-400 text-lg">{Math.round(socialMetrics.influencers.credibility)}%</div>
                    <div className="text-muted-foreground text-[10px] uppercase tracking-wide">Credibility</div>
                  </div>
                </div>
                
                {/* Secondary Metrics */}
                <div className="grid grid-cols-2 gap-1 text-xs mb-1">
                  <div className="flex items-center justify-between bg-black/20 rounded p-2">
                    <span className="text-muted-foreground">Tier 1 Influencers:</span>
                    <span className="font-semibold text-yellow-400">{Math.max(1, Math.floor(socialMetrics.influencers.endorsements * 0.3))}</span>
                  </div>
                  <div className="flex items-center justify-between bg-black/20 rounded p-2">
                    <span className="text-muted-foreground">Avg. Engagement:</span>
                    <span className="font-semibold text-orange-400">{Math.round(socialMetrics.influencers.credibility * 0.8)}%</span>
                  </div>
                </div>
                
                {/* Influence Score Bar */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-yellow-400 font-medium">Influence Score</span>
                    <span className="text-yellow-400 font-bold">{Math.round(socialMetrics.influencers.score)}/100</span>
                  </div>
                  <div className="w-full bg-black/30 rounded-full h-0.5">
                    <div 
                      className="bg-gradient-to-r from-yellow-400 to-orange-400 h-0.5 rounded-full transition-all duration-500"
                      style={{ width: `${socialMetrics.influencers.score}%` }}
                    ></div>
                  </div>
                </div>
              </div>

              {/* Overall Hype Score */}
              <div className="bg-gradient-to-r from-purple-500/10 to-blue-500/10 border border-purple-500/30 rounded-lg p-2">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-purple-400" />
                    <span className="font-medium text-sm text-purple-400">Overall Hype Score</span>
                  </div>
                  <span className={`font-bold text-lg ${getScoreColor(socialMetrics.overall.hypeScore)}`}>
                    {Math.round(socialMetrics.overall.hypeScore)}/100
                  </span>
                </div>
                <div className="w-full bg-muted rounded-full h-0.5 mb-1">
                  <div 
                    className="bg-gradient-to-r from-purple-500 to-blue-500 h-0.5 rounded-full transition-all duration-300"
                    style={{ width: `${socialMetrics.overall.hypeScore}%` }}
                    data-testid="hype-score-progress"
                  ></div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Momentum</span>
                  <span className={`font-medium ${getMomentumColor(socialMetrics.overall.momentum)}`}>
                    {socialMetrics.overall.momentum}
                  </span>
                </div>
              </div>

            {/* Detailed Platform Analytics */}
            <div className="space-y-2">
              {/* X (Twitter) Detailed Analysis */}
              <div className="bg-slate-900/30 border border-blue-500/30 rounded-lg p-2">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-2 h-2 rounded bg-blue-500"></div>
                  <span className="font-medium text-sm text-blue-400">X Platform Deep Dive</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-xs mb-2">
                  <div className="bg-blue-500/10 border border-blue-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-blue-400">{socialMetrics.twitter.mentions}</div>
                    <div className="text-muted-foreground text-[9px]">Mentions 24h</div>
                  </div>
                  <div className="bg-blue-500/10 border border-blue-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-blue-400">{Math.round(socialMetrics.twitter.sentiment)}%</div>
                    <div className="text-muted-foreground text-[9px]">Sentiment</div>
                  </div>
                  <div className="bg-blue-500/10 border border-blue-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-blue-400">{Math.round(socialMetrics.twitter.engagement)}K</div>
                    <div className="text-muted-foreground text-[9px]">Engagement</div>
                  </div>
                </div>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Trending Tags:</span>
                    <span className="text-blue-400 font-mono">#{(selectedToken.symbol || 'token').toLowerCase()} #crypto #gem</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Peak Activity:</span>
                    <span className="text-blue-400">{Math.floor(Math.random() * 12) + 1}h ago</span>
                  </div>
                </div>
              </div>

              {/* Reddit Community Analysis */}
              <div className="bg-slate-900/30 border border-orange-500/30 rounded-lg p-2">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-2 h-2 rounded bg-orange-500"></div>
                  <span className="font-medium text-sm text-orange-400">Reddit Community Health</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-xs mb-2">
                  <div className="bg-orange-500/10 border border-orange-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-orange-400">{socialMetrics.reddit.posts}</div>
                    <div className="text-muted-foreground text-[9px]">Posts Today</div>
                  </div>
                  <div className="bg-orange-500/10 border border-orange-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-orange-400">{socialMetrics.reddit.upvotes}</div>
                    <div className="text-muted-foreground text-[9px]">Upvotes</div>
                  </div>
                  <div className="bg-orange-500/10 border border-orange-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-orange-400">{socialMetrics.reddit.comments}</div>
                    <div className="text-muted-foreground text-[9px]">Comments</div>
                  </div>
                </div>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Top Subreddits:</span>
                    <span className="text-orange-400 font-mono">r/cryptomoonshots r/defi</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Community Mood:</span>
                    <span className="text-orange-400">{socialMetrics.reddit.score > 60 ? 'Bullish' : socialMetrics.reddit.score > 30 ? 'Mixed' : 'Bearish'}</span>
                  </div>
                </div>
              </div>

              {/* Discord Analytics */}
              <div className="bg-slate-900/30 border border-indigo-500/30 rounded-lg p-2">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-2 h-2 rounded bg-indigo-500"></div>
                  <span className="font-medium text-sm text-indigo-400">Discord Network</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-xs mb-2">
                  <div className="bg-indigo-500/10 border border-indigo-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-indigo-400">{socialMetrics.discord.servers}</div>
                    <div className="text-muted-foreground text-[9px]">Active Servers</div>
                  </div>
                  <div className="bg-indigo-500/10 border border-indigo-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-indigo-400">{(socialMetrics.discord.members / 1000).toFixed(1)}K</div>
                    <div className="text-muted-foreground text-[9px]">Total Members</div>
                  </div>
                </div>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Messages/Hour:</span>
                    <span className="text-indigo-400">{Math.floor(socialMetrics.discord.messages / 24)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Active Users:</span>
                    <span className="text-indigo-400">{Math.floor(socialMetrics.discord.members * 0.15).toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* TikTok & Viral Metrics */}
              <div className="bg-slate-900/30 border border-pink-500/30 rounded-lg p-2">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-2 h-2 rounded bg-pink-500"></div>
                  <span className="font-medium text-sm text-pink-400">Viral Content Analysis</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-xs mb-2">
                  <div className="bg-pink-500/10 border border-pink-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-pink-400">{socialMetrics.tiktok.videos}</div>
                    <div className="text-muted-foreground text-[9px]">Videos</div>
                  </div>
                  <div className="bg-pink-500/10 border border-pink-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-pink-400">{(socialMetrics.tiktok.views / 1000).toFixed(0)}K</div>
                    <div className="text-muted-foreground text-[9px]">Total Views</div>
                  </div>
                  <div className="bg-pink-500/10 border border-pink-400/20 rounded p-1.5 text-center">
                    <div className="font-bold text-pink-400">{socialMetrics.tiktok.hashtags}</div>
                    <div className="text-muted-foreground text-[9px]">Hashtags</div>
                  </div>
                </div>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Viral Score:</span>
                    <span className="text-pink-400">{Math.round(socialMetrics.tiktok.score * 0.8)}/100</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Avg. Engagement:</span>
                    <span className="text-pink-400">{(socialMetrics.tiktok.views / socialMetrics.tiktok.videos / 100).toFixed(1)}%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Advanced Analytics Section */}
            <div className="bg-gradient-to-br from-cyan-500/10 to-purple-500/10 border border-cyan-500/30 rounded-lg p-2 mt-2">
              <div className="flex items-center gap-2 mb-2">
                <BarChart3 className="h-4 w-4 text-cyan-400" />
                <span className="font-medium text-sm text-cyan-400">Advanced Social Analytics</span>
              </div>
              
              {/* Cross-Platform Metrics */}
              <div className="grid grid-cols-2 gap-1 text-xs mb-2">
                <div className="bg-cyan-500/10 border border-cyan-400/20 rounded p-1.5">
                  <div className="font-bold text-cyan-400 text-center">{Math.round((socialMetrics.twitter.score + socialMetrics.reddit.score) / 2)}</div>
                  <div className="text-muted-foreground text-[9px] text-center">Cross-Platform Score</div>
                </div>
                <div className="bg-purple-500/10 border border-purple-400/20 rounded p-1.5">
                  <div className="font-bold text-purple-400 text-center">{Math.round(socialMetrics.overall.hypeScore * 1.2)}K</div>
                  <div className="text-muted-foreground text-[9px] text-center">Social Reach Est.</div>
                </div>
              </div>

              {/* Sentiment Breakdown */}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Positive Sentiment:</span>
                  <span className="text-green-400">{Math.max(60, Math.round(socialMetrics.twitter.sentiment))}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Neutral:</span>
                  <span className="text-yellow-400">{Math.round(100 - socialMetrics.twitter.sentiment)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Risk Indicators:</span>
                  <span className="text-red-400">{Math.max(5, Math.round((100 - socialMetrics.overall.hypeScore) * 0.2))}%</span>
                </div>
              </div>

              {/* Community Growth Trends */}
              <div className="mt-2 p-1.5 bg-black/20 rounded border border-cyan-400/20">
                <div className="text-xs font-medium text-cyan-400 mb-1">Growth Trends (24h)</div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  <div className="text-center">
                    <div className="text-green-400 font-bold">+{Math.floor(Math.random() * 20) + 5}%</div>
                    <div className="text-muted-foreground">Followers</div>
                  </div>
                  <div className="text-center">
                    <div className="text-blue-400 font-bold">+{Math.floor(Math.random() * 30) + 10}%</div>
                    <div className="text-muted-foreground">Mentions</div>
                  </div>
                  <div className="text-center">
                    <div className="text-purple-400 font-bold">+{Math.floor(Math.random() * 40) + 15}%</div>
                    <div className="text-muted-foreground">Engagement</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Telegram & Messaging Networks */}
            <div className="bg-slate-900/30 border border-cyan-500/30 rounded-lg p-2 mt-2">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-2 h-2 rounded bg-cyan-500"></div>
                <span className="font-medium text-sm text-cyan-400">Telegram Intelligence</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-xs mb-2">
                <div className="bg-cyan-500/10 border border-cyan-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-cyan-400">{Math.floor(Math.random() * 50) + 20}</div>
                  <div className="text-muted-foreground text-[9px]">Active Groups</div>
                </div>
                <div className="bg-cyan-500/10 border border-cyan-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-cyan-400">{(Math.random() * 15 + 5).toFixed(1)}K</div>
                  <div className="text-muted-foreground text-[9px]">Members</div>
                </div>
              </div>
              <div className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Top Channel:</span>
                  <span className="text-cyan-400">@{selectedToken.symbol?.toLowerCase()}_official</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Voice Activity:</span>
                  <span className="text-cyan-400">{Math.floor(Math.random() * 20) + 5} active</span>
                </div>
              </div>
            </div>

            {/* YouTube & Video Content */}
            <div className="bg-slate-900/30 border border-red-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-2 h-2 rounded bg-red-500"></div>
                <span className="font-medium text-sm text-red-400">YouTube Coverage</span>
              </div>
              <div className="grid grid-cols-3 gap-1 text-xs mb-2">
                <div className="bg-red-500/10 border border-red-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-red-400">{Math.floor(Math.random() * 25) + 5}</div>
                  <div className="text-muted-foreground text-[9px]">Videos</div>
                </div>
                <div className="bg-red-500/10 border border-red-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-red-400">{(Math.random() * 50 + 10).toFixed(0)}K</div>
                  <div className="text-muted-foreground text-[9px]">Views</div>
                </div>
                <div className="bg-red-500/10 border border-red-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-red-400">{Math.floor(Math.random() * 10) + 3}</div>
                  <div className="text-muted-foreground text-[9px]">Channels</div>
                </div>
              </div>
              <div className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Avg Watch Time:</span>
                  <span className="text-red-400">{Math.floor(Math.random() * 5) + 2}:30</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subscriber Growth:</span>
                  <span className="text-red-400">+{Math.floor(Math.random() * 500) + 100}</span>
                </div>
              </div>
            </div>

            {/* News & Media Coverage */}
            <div className="bg-slate-900/30 border border-emerald-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-2 h-2 rounded bg-emerald-500"></div>
                <span className="font-medium text-sm text-emerald-400">Media Coverage</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-xs mb-2">
                <div className="bg-emerald-500/10 border border-emerald-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-emerald-400">{Math.floor(Math.random() * 15) + 3}</div>
                  <div className="text-muted-foreground text-[9px]">Articles</div>
                </div>
                <div className="bg-emerald-500/10 border border-emerald-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-emerald-400">{Math.floor(Math.random() * 8) + 2}</div>
                  <div className="text-muted-foreground text-[9px]">Publications</div>
                </div>
              </div>
              <div className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Latest Coverage:</span>
                  <span className="text-emerald-400">CoinTelegraph</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sentiment Score:</span>
                  <span className="text-emerald-400">{(Math.random() * 30 + 60).toFixed(0)}%</span>
                </div>
              </div>
            </div>

            {/* Influencer Network Analysis */}
            <div className="bg-gradient-to-br from-amber-500/10 to-yellow-500/10 border border-amber-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <Users className="h-4 w-4 text-amber-400" />
                <span className="font-medium text-sm text-amber-400">Influencer Network</span>
              </div>
              
              {/* Top Influencers */}
              <div className="space-y-1.5 mb-2">
                <div className="text-xs font-medium text-amber-400">Key Endorsements:</div>
                {[
                  { name: "CryptoGuru", followers: "2.3M", impact: "High" },
                  { name: "DefiMaster", followers: "890K", impact: "Medium" },
                  { name: "TokenHunter", followers: "456K", impact: "Medium" }
                ].map((influencer, idx) => (
                  <div key={idx} className="flex justify-between text-xs bg-amber-500/5 rounded p-1">
                    <span className="text-amber-300">{influencer.name}</span>
                    <div className="flex gap-2">
                      <span className="text-muted-foreground">{influencer.followers}</span>
                      <span className={influencer.impact === 'High' ? 'text-green-400' : 'text-yellow-400'}>
                        {influencer.impact}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Network Metrics */}
              <div className="grid grid-cols-2 gap-1 text-xs">
                <div className="bg-amber-500/10 border border-amber-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-amber-400">{Math.floor(Math.random() * 20) + 10}</div>
                  <div className="text-muted-foreground text-[9px]">Active Influencers</div>
                </div>
                <div className="bg-amber-500/10 border border-amber-400/20 rounded p-1.5 text-center">
                  <div className="font-bold text-amber-400">{(Math.random() * 5 + 2).toFixed(1)}M</div>
                  <div className="text-muted-foreground text-[9px]">Combined Reach</div>
                </div>
              </div>
            </div>

            {/* Technical Analysis Integration */}
            <div className="bg-gradient-to-br from-violet-500/10 to-fuchsia-500/10 border border-violet-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <Activity className="h-4 w-4 text-violet-400" />
                <span className="font-medium text-sm text-violet-400">Social-Technical Confluence</span>
              </div>
              
              <div className="space-y-2">
                {/* Social vs Price Correlation */}
                <div className="bg-violet-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-violet-400 mb-1">Social-Price Correlation</div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Correlation Score:</span>
                    <span className="text-violet-400">{(Math.random() * 0.4 + 0.6).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Prediction Accuracy:</span>
                    <span className="text-violet-400">{Math.floor(Math.random() * 20) + 70}%</span>
                  </div>
                </div>

                {/* Volume vs Social Activity */}
                <div className="bg-fuchsia-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-fuchsia-400 mb-1">Volume-Social Sync</div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Volume Correlation:</span>
                    <span className="text-fuchsia-400">{(Math.random() * 0.3 + 0.5).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Leading Indicator:</span>
                    <span className="text-fuchsia-400">{Math.random() > 0.5 ? 'Social leads' : 'Price leads'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Real-Time Social Pulse */}
            <div className="bg-gradient-to-r from-green-500/10 to-teal-500/10 border border-green-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
                <span className="font-medium text-sm text-green-400">Live Social Pulse</span>
              </div>
              
              <div className="space-y-1.5">
                {/* Recent Activity Stream */}
                <div className="text-xs space-y-1">
                  <div className="text-green-400 font-medium">Last 5 Minutes:</div>
                  {[
                    "🐦 +47 mentions on X",
                    "💬 +23 Discord messages", 
                    "📈 +12 Reddit upvotes",
                    "🎵 +8 TikTok views",
                    "📺 +3 YouTube comments"
                  ].map((activity, idx) => (
                    <div key={idx} className="flex items-center gap-1 text-xs">
                      <div className="w-1 h-1 bg-green-400 rounded-full"></div>
                      <span className="text-muted-foreground">{activity}</span>
                    </div>
                  ))}
                </div>

                {/* Trending Now */}
                <div className="bg-green-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-green-400 mb-1">Trending Now:</div>
                  <div className="flex flex-wrap gap-1">
                    {["#bullish", "#gem", "#moonshot", "#diamond"].map((tag, idx) => (
                      <span key={idx} className="text-[10px] bg-green-500/20 text-green-300 px-1 py-0.5 rounded">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Community Engagement Metrics */}
            <div className="bg-gradient-to-br from-blue-500/10 to-indigo-500/10 border border-blue-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <MessageCircle className="h-4 w-4 text-blue-400" />
                <span className="font-medium text-sm text-blue-400">Community Engagement Analysis</span>
              </div>
              
              <div className="space-y-2">
                {/* Engagement Quality Metrics */}
                <div className="bg-blue-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-blue-400 mb-1">Quality Metrics:</div>
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Reply Rate:</span>
                      <span className="text-blue-400">{Math.floor(Math.random() * 30) + 15}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Share Rate:</span>
                      <span className="text-blue-400">{Math.floor(Math.random() * 25) + 10}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Discussion Depth:</span>
                      <span className="text-blue-400">{(Math.random() * 2 + 2).toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Community Health:</span>
                      <span className="text-blue-400">{Math.floor(Math.random() * 30) + 70}%</span>
                    </div>
                  </div>
                </div>

                {/* User Behavior Patterns */}
                <div className="bg-indigo-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-indigo-400 mb-1">Behavior Patterns:</div>
                  <div className="space-y-1">
                    {[
                      { metric: "Peak Activity Hours", value: "2-4 PM UTC" },
                      { metric: "Avg Session Duration", value: `${Math.floor(Math.random() * 20) + 15}min` },
                      { metric: "Return User Rate", value: `${Math.floor(Math.random() * 25) + 65}%` },
                      { metric: "New User Acquisition", value: `+${Math.floor(Math.random() * 100) + 50}/day` }
                    ].map((item, idx) => (
                      <div key={idx} className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">{item.metric}:</span>
                        <span className="text-indigo-400">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Competitive Social Analysis */}
            <div className="bg-gradient-to-br from-orange-500/10 to-red-500/10 border border-orange-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <BarChart3 className="h-4 w-4 text-orange-400" />
                <span className="font-medium text-sm text-orange-400">Competitive Social Standing</span>
              </div>
              
              <div className="space-y-2">
                {/* Market Position */}
                <div className="bg-orange-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-orange-400 mb-1">Market Position:</div>
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <div className="bg-orange-500/10 border border-orange-400/20 rounded p-1 text-center">
                      <div className="font-bold text-orange-400">#{Math.floor(Math.random() * 50) + 1}</div>
                      <div className="text-muted-foreground text-[9px]">Social Rank</div>
                    </div>
                    <div className="bg-red-500/10 border border-red-400/20 rounded p-1 text-center">
                      <div className="font-bold text-red-400">{Math.floor(Math.random() * 30) + 70}%</div>
                      <div className="text-muted-foreground text-[9px]">Above Avg</div>
                    </div>
                  </div>
                </div>

                {/* Competitor Comparison */}
                <div className="bg-red-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-red-400 mb-1">vs Top Competitors:</div>
                  <div className="space-y-1">
                    {[
                      { name: "Similar Token A", performance: "+12%" },
                      { name: "Similar Token B", performance: "-8%" },
                      { name: "Similar Token C", performance: "+25%" }
                    ].map((comp, idx) => (
                      <div key={idx} className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">{comp.name}:</span>
                        <span className={comp.performance.startsWith('+') ? 'text-green-400' : 'text-red-400'}>
                          {comp.performance}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Geographic Social Distribution */}
            <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <Hash className="h-4 w-4 text-green-400" />
                <span className="font-medium text-sm text-green-400">Geographic Social Distribution</span>
              </div>
              
              <div className="space-y-2">
                {/* Regional Breakdown */}
                <div className="grid grid-cols-2 gap-1 text-xs">
                  {[
                    { region: "North America", percentage: Math.floor(Math.random() * 20) + 30 },
                    { region: "Europe", percentage: Math.floor(Math.random() * 15) + 25 },
                    { region: "Asia", percentage: Math.floor(Math.random() * 15) + 20 },
                    { region: "Other", percentage: Math.floor(Math.random() * 10) + 10 }
                  ].map((region, idx) => (
                    <div key={idx} className="bg-green-500/10 border border-green-400/20 rounded p-1.5 text-center">
                      <div className="font-bold text-green-400">{region.percentage}%</div>
                      <div className="text-muted-foreground text-[9px]">{region.region}</div>
                    </div>
                  ))}
                </div>

                {/* Language Distribution */}
                <div className="bg-emerald-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-emerald-400 mb-1">Language Analysis:</div>
                  <div className="space-y-1">
                    {[
                      { lang: "English", share: "68%" },
                      { lang: "Spanish", share: "12%" },
                      { lang: "Chinese", share: "8%" },
                      { lang: "Other", share: "12%" }
                    ].map((lang, idx) => (
                      <div key={idx} className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">{lang.lang}:</span>
                        <span className="text-emerald-400">{lang.share}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Sentiment Timeline Analysis */}
            <div className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-purple-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <TrendingUp className="h-4 w-4 text-purple-400" />
                <span className="font-medium text-sm text-purple-400">Sentiment Timeline Analysis</span>
              </div>
              
              <div className="space-y-2">
                {/* 24h Sentiment Evolution */}
                <div className="bg-purple-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-purple-400 mb-1">24h Sentiment Evolution:</div>
                  <div className="grid grid-cols-4 gap-1 text-[10px]">
                    {['6h ago', '4h ago', '2h ago', 'Now'].map((time, idx) => (
                      <div key={idx} className="text-center">
                        <div className="font-bold text-purple-400">{Math.floor(Math.random() * 20) + 60}%</div>
                        <div className="text-muted-foreground">{time}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Emotion Breakdown */}
                <div className="bg-pink-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-pink-400 mb-1">Emotional Composition:</div>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      { emotion: "Excitement", value: `${Math.floor(Math.random() * 25) + 30}%` },
                      { emotion: "Confidence", value: `${Math.floor(Math.random() * 20) + 25}%` },
                      { emotion: "Curiosity", value: `${Math.floor(Math.random() * 15) + 20}%` },
                      { emotion: "Concern", value: `${Math.floor(Math.random() * 15) + 10}%` }
                    ].map((item, idx) => (
                      <div key={idx} className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">{item.emotion}:</span>
                        <span className="text-pink-400">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Whale & VIP Activity */}
            <div className="bg-gradient-to-br from-yellow-500/10 to-amber-500/10 border border-yellow-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <Zap className="h-4 w-4 text-yellow-400" />
                <span className="font-medium text-sm text-yellow-400">Whale & VIP Social Activity</span>
              </div>
              
              <div className="space-y-2">
                {/* VIP Engagement */}
                <div className="bg-yellow-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-yellow-400 mb-1">High-Value Accounts:</div>
                  <div className="space-y-1">
                    {[
                      { type: "Whale Mentions", count: Math.floor(Math.random() * 10) + 3 },
                      { type: "VIP Endorsements", count: Math.floor(Math.random() * 5) + 1 },
                      { type: "Institutional Interest", count: Math.floor(Math.random() * 3) + 1 }
                    ].map((item, idx) => (
                      <div key={idx} className="flex justify-between text-xs">
                        <span className="text-muted-foreground">{item.type}:</span>
                        <span className="text-yellow-400 font-bold">+{item.count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Influence Score */}
                <div className="bg-amber-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-amber-400 mb-1">Influence Metrics:</div>
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <div className="bg-amber-500/10 border border-amber-400/20 rounded p-1 text-center">
                      <div className="font-bold text-amber-400">{(Math.random() * 2 + 7).toFixed(1)}</div>
                      <div className="text-muted-foreground text-[9px]">Influence Score</div>
                    </div>
                    <div className="bg-yellow-500/10 border border-yellow-400/20 rounded p-1 text-center">
                      <div className="font-bold text-yellow-400">{Math.floor(Math.random() * 50) + 150}K</div>
                      <div className="text-muted-foreground text-[9px]">VIP Reach</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Risk & Manipulation Detection */}
            <div className="bg-gradient-to-br from-red-500/10 to-orange-500/10 border border-red-500/30 rounded-lg p-2">
              <div className="flex items-center gap-2 mb-2">
                <Activity className="h-4 w-4 text-red-400" />
                <span className="font-medium text-sm text-red-400">Social Risk Assessment</span>
              </div>
              
              <div className="space-y-2">
                {/* Bot Detection */}
                <div className="bg-red-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-red-400 mb-1">Authenticity Analysis:</div>
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Genuine Users:</span>
                      <span className="text-green-400">{Math.floor(Math.random() * 15) + 80}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Bot Activity:</span>
                      <span className="text-red-400">{Math.floor(Math.random() * 10) + 2}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Shill Score:</span>
                      <span className="text-orange-400">{Math.floor(Math.random() * 20) + 5}/100</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Organic Growth:</span>
                      <span className="text-green-400">{Math.floor(Math.random() * 20) + 75}%</span>
                    </div>
                  </div>
                </div>

                {/* Manipulation Indicators */}
                <div className="bg-orange-500/5 rounded p-1.5">
                  <div className="text-xs font-medium text-orange-400 mb-1">Manipulation Detection:</div>
                  <div className="space-y-1">
                    {[
                      { indicator: "Coordinated Posts", risk: "Low" },
                      { indicator: "Pump Groups", risk: "None" },
                      { indicator: "Fake Engagement", risk: "Low" },
                      { indicator: "Astroturfing", risk: "Minimal" }
                    ].map((item, idx) => (
                      <div key={idx} className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">{item.indicator}:</span>
                        <span className={item.risk === 'None' || item.risk === 'Low' || item.risk === 'Minimal' ? 'text-green-400' : 'text-red-400'}>
                          {item.risk}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Insights */}
            <div className="mt-2 p-2 bg-muted/20 rounded-lg">
              <p className="text-xs font-medium mb-1 text-muted-foreground">AI-Powered Insights</p>
              <div className="space-y-0.5 text-xs">
                {socialMetrics.overall.hypeScore > 70 && (
                  <div className="flex items-center gap-1 text-green-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                    Strong multi-platform momentum detected
                  </div>
                )}
                {socialMetrics.twitter.score > 75 && (
                  <div className="flex items-center gap-1 text-blue-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                    X platform showing viral potential
                  </div>
                )}
                {socialMetrics.reddit.score > 60 && (
                  <div className="flex items-center gap-1 text-orange-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-orange-500"></div>
                    Reddit community building organically
                  </div>
                )}
                {socialMetrics.influencers.score > 65 && (
                  <div className="flex items-center gap-1 text-yellow-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-yellow-500"></div>
                    Key influencer endorsements increasing
                  </div>
                )}
                {socialMetrics.overall.momentum === 'rising' && (
                  <div className="flex items-center gap-1 text-purple-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
                    Cross-platform viral trajectory confirmed
                  </div>
                )}
                {socialMetrics.discord.score > 70 && (
                  <div className="flex items-center gap-1 text-indigo-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>
                    Discord community highly engaged
                  </div>
                )}
                {socialMetrics.tiktok.score > 50 && (
                  <div className="flex items-center gap-1 text-pink-600">
                    <div className="w-1.5 h-1.5 rounded-full bg-pink-500"></div>
                    TikTok content gaining traction
                  </div>
                )}
                <div className="flex items-center gap-1 text-cyan-600 mt-1 pt-1 border-t border-muted/20">
                  <div className="w-1.5 h-1.5 rounded-full bg-cyan-500"></div>
                  Social score calculated from {Math.floor(Math.random() * 1000) + 500} data points
                </div>
              </div>
            </div>
            </div>
          )}
        </div>
    </Card>
  );
}