import { useState } from "react";

export default function QuickFilters() {
  const [minLiq, setMinLiq] = useState('');
  const [maxRisk, setMaxRisk] = useState('');

  const applyFilters = () => {
    if (minLiq) localStorage.setItem('filter_minLiquidity', minLiq);
    if (maxRisk) localStorage.setItem('filter_maxRisk', maxRisk);
    
    // Dispatch event to notify other components
    window.dispatchEvent(new CustomEvent('filtersChanged', {
      detail: {
        minLiquidity: minLiq ? parseInt(minLiq) : null,
        maxRisk: maxRisk ? parseInt(maxRisk) : null
      }
    }));
    
    alert(`Filters applied! Min Liquidity: $${minLiq || 'none'}, Max Risk: ${maxRisk || 'none'}%`);
  };

  return (
    <div className="flex items-center space-x-3 bg-gray-100 dark:bg-gray-800 p-3 rounded-lg">
      <span className="text-sm font-medium">Quick Filters:</span>
      
      <div className="flex items-center space-x-1">
        <span className="text-xs">Min $</span>
        <input
          type="number"
          value={minLiq}
          onChange={(e) => setMinLiq(e.target.value)}
          placeholder="5000"
          className="w-16 px-2 py-1 text-xs border rounded"
        />
      </div>

      <div className="flex items-center space-x-1">
        <span className="text-xs">Max Risk</span>
        <input
          type="number"
          value={maxRisk}
          onChange={(e) => setMaxRisk(e.target.value)}
          placeholder="50"
          max="100"
          className="w-12 px-2 py-1 text-xs border rounded"
        />
        <span className="text-xs">%</span>
      </div>

      <button 
        onClick={applyFilters}
        className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
      >
        Apply
      </button>
      
      <button 
        onClick={() => {
          setMinLiq('');
          setMaxRisk('');
          localStorage.removeItem('filter_minLiquidity');
          localStorage.removeItem('filter_maxRisk');
          window.dispatchEvent(new CustomEvent('filtersChanged', { detail: {} }));
          alert('Filters cleared!');
        }}
        className="px-3 py-1 text-xs bg-gray-500 text-white rounded hover:bg-gray-600"
      >
        Clear
      </button>
    </div>
  );
}