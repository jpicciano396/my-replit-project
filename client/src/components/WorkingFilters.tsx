export default function WorkingFilters() {
  return (
    <div className="p-6 bg-white dark:bg-gray-900 rounded-lg border">
      <h3 className="text-lg font-semibold mb-4">Token Filters</h3>
      
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-2">Min Liquidity (USD)</label>
          <input
            type="number"
            defaultValue="5000"
            onChange={(e) => {
              localStorage.setItem('minLiquidity', e.target.value);
              console.log('Min liquidity set to:', e.target.value);
            }}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Max Risk Score (%)</label>
          <input
            type="number"
            min="0"
            max="100"
            defaultValue="50"
            onChange={(e) => {
              localStorage.setItem('maxRisk', e.target.value);
              console.log('Max risk set to:', e.target.value);
            }}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Min Potential Score (%)</label>
          <input
            type="number"
            min="0"
            max="100"
            defaultValue="30"
            onChange={(e) => {
              localStorage.setItem('minPotential', e.target.value);
              console.log('Min potential set to:', e.target.value);
            }}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
          />
        </div>

        <div className="flex items-center space-x-2">
          <input
            type="checkbox"
            id="excludeRugs"
            defaultChecked={true}
            onChange={(e) => {
              localStorage.setItem('excludeRugs', e.target.checked.toString());
              console.log('Exclude rugs:', e.target.checked);
            }}
            className="w-4 h-4"
          />
          <label htmlFor="excludeRugs" className="text-sm font-medium">Exclude Rug Pulls</label>
        </div>

        <button
          onClick={() => {
            alert('Filter settings saved!');
            window.location.reload();
          }}
          className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
        >
          Save Filter Settings
        </button>

        <div className="text-xs text-gray-500 mt-4">
          Current settings saved to browser storage. Check console for values.
        </div>
      </div>
    </div>
  );
}