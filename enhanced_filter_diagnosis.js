// Enhanced Filter Tab Diagnosis Script
// Based on improved React/SPA compatibility logic

console.log("=== ENHANCED FILTER TAB DIAGNOSIS ===");
console.log("Timestamp:", new Date().toISOString());

// Wait for DOM and React to be ready
const waitForReact = () => {
  return new Promise((resolve) => {
    const checkReact = () => {
      if (document.readyState === 'complete' && window.React) {
        setTimeout(resolve, 100); // Additional delay for React hydration
      } else {
        setTimeout(checkReact, 50);
      }
    };
    checkReact();
  });
};

const runDiagnosis = async () => {
  console.log("\n1. BASIC DOM STATE:");
  console.log("Document ready state:", document.readyState);
  console.log("React available:", typeof window.React !== 'undefined');
  console.log("Current URL:", window.location.href);
  console.log("Path:", window.location.pathname);

  console.log("\n2. SETTINGS PAGE CHECK:");
  const isSettingsPage = window.location.pathname === '/settings';
  console.log("On settings page:", isSettingsPage);
  
  if (!isSettingsPage) {
    console.log("❌ NOT ON SETTINGS PAGE - Navigate to /settings first");
    return;
  }

  console.log("\n3. TABS CONTAINER:");
  const tabsContainer = document.querySelector('[data-testid="settings-tabs"]');
  console.log("Tabs container found:", tabsContainer ? "✅ YES" : "❌ NO");
  
  if (tabsContainer) {
    console.log("Container HTML:", tabsContainer.outerHTML);
    console.log("Children count:", tabsContainer.children.length);
  }

  console.log("\n4. FILTERS TAB CHECK (Multiple Selectors):");
  
  // Enhanced selector strategy
  const selectors = [
    '[data-testid="tab-filters"]',
    '[data-value="filters"]', 
    'button[value="filters"]',
    'button[data-value="filters"]',
    '*[aria-controls*="filters"]',
    'button:contains("Filters")',
    '[data-testid*="filter"]'
  ];
  
  let filtersTab = null;
  let workingSelector = null;
  
  for (const selector of selectors) {
    try {
      const element = document.querySelector(selector);
      if (element) {
        filtersTab = element;
        workingSelector = selector;
        break;
      }
    } catch (e) {
      console.log(`Selector "${selector}" failed:`, e.message);
    }
  }
  
  console.log("Filters tab found:", filtersTab ? "✅ YES" : "❌ NO");
  console.log("Working selector:", workingSelector || "NONE");
  
  if (filtersTab) {
    console.log("Tab element:", filtersTab.tagName);
    console.log("Tab text:", filtersTab.textContent?.trim());
    console.log("Tab attributes:", Array.from(filtersTab.attributes).map(a => `${a.name}="${a.value}"`));
    console.log("Tab disabled:", filtersTab.disabled || filtersTab.hasAttribute('disabled'));
    console.log("Tab aria-selected:", filtersTab.getAttribute('aria-selected'));
    console.log("Tab data-state:", filtersTab.getAttribute('data-state'));
    console.log("Tab visible:", !!(filtersTab.offsetWidth || filtersTab.offsetHeight));
    
    console.log("\n5. CLICK TEST:");
    try {
      console.log("Attempting click...");
      
      // Enhanced click simulation
      const clickEvent = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window,
        detail: 1
      });
      
      filtersTab.focus();
      filtersTab.dispatchEvent(clickEvent);
      
      // Also try mousedown/mouseup for better compatibility
      filtersTab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      filtersTab.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      
      console.log("Click events dispatched ✅");
      
      // Wait and check if state changed
      setTimeout(() => {
        console.log("Post-click aria-selected:", filtersTab.getAttribute('aria-selected'));
        console.log("Post-click data-state:", filtersTab.getAttribute('data-state'));
        
        // Check if filters content is now visible
        const filterContent = document.querySelector('[data-testid="filter-content"]');
        console.log("Filter content visible:", filterContent ? "✅ YES" : "❌ NO");
        
        if (filterContent) {
          console.log("Filter content style display:", getComputedStyle(filterContent).display);
          console.log("Filter content visible dimensions:", {
            width: filterContent.offsetWidth,
            height: filterContent.offsetHeight
          });
        }
      }, 200);
      
    } catch (error) {
      console.log("❌ Click failed:", error.message);
    }
  }

  console.log("\n6. FILTER CONTENT CHECK:");
  const filterContent = document.querySelector('[data-testid="filter-content"]');
  const simpleTestFilter = document.querySelector('[data-testid="filter-test-container"]');
  
  console.log("Filter content element:", filterContent ? "✅ YES" : "❌ NO");
  console.log("SimpleTestFilter element:", simpleTestFilter ? "✅ YES" : "❌ NO");
  
  if (filterContent) {
    console.log("Content display style:", getComputedStyle(filterContent).display);
    console.log("Content visibility:", getComputedStyle(filterContent).visibility);
    console.log("Content dimensions:", {
      width: filterContent.offsetWidth,
      height: filterContent.offsetHeight
    });
  }
  
  if (simpleTestFilter) {
    console.log("Test filter visible:", !!(simpleTestFilter.offsetWidth || simpleTestFilter.offsetHeight));
    console.log("Test filter background:", getComputedStyle(simpleTestFilter).backgroundColor);
  }

  console.log("\n7. ALL TABS CHECK:");
  const allTabs = document.querySelectorAll('[data-testid*="tab-"], button[value], [role="tab"]');
  console.log("Total tab elements found:", allTabs.length);
  
  allTabs.forEach((tab, index) => {
    console.log(`Tab ${index + 1}:`, {
      text: tab.textContent?.trim(),
      value: tab.getAttribute('value') || tab.getAttribute('data-value'),
      selected: tab.getAttribute('aria-selected') === 'true',
      active: tab.getAttribute('data-state') === 'active'
    });
  });

  console.log("\n=== DIAGNOSIS COMPLETE ===");
};

// Run diagnosis when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(runDiagnosis, 500);
  });
} else {
  waitForReact().then(runDiagnosis);
}