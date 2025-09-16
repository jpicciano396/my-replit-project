import { useState } from "react";

export default function TestFilters() {
  const [count, setCount] = useState(0);
  const [text, setText] = useState("default");

  return (
    <div className="p-6 border-2 border-green-500 bg-green-50 dark:bg-green-900/20">
      <h2 className="text-xl font-bold mb-4">WORKING FILTER TEST</h2>
      
      <div className="space-y-4">
        <div>
          <label>Test Counter: {count}</label>
          <button 
            onClick={() => setCount(c => c + 1)}
            className="ml-2 px-3 py-1 bg-blue-500 text-white rounded"
          >
            Click Me
          </button>
        </div>
        
        <div>
          <label>Test Input:</label>
          <input 
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="ml-2 px-2 py-1 border rounded"
          />
        </div>
        
        <div className="text-sm">
          <div>Count: {count}</div>
          <div>Text: {text}</div>
        </div>
      </div>
    </div>
  );
}