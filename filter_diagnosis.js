// === COMPLETE FILTER DIAGNOSIS SCRIPT (Improved) ===
console.log("=== FILTER DIAGNOSIS SCRIPT (Improved) ===");

// 1. Page check
console.log("1. PAGE CHECK:");
console.log("Current URL:", window.location.href);
console.log("Current path:", window.location.pathname);

// 2. Settings page detection
console.log("\n2. SETTINGS PAGE CHECK:");
const settingsLink = document.querySelector('a[href*="settings"]');
console.log("Settings link found:", settingsLink ? "YES" : "NO");
if (settingsLink) console.log("Settings link element:", settingsLink.outerHTML);

// 3. Tabs check
console.log("\n3. TABS CHECK:");
const tabs = document.querySelectorAll('[data-testid*="tab"], [role="tab"], button[data-state]');
console.log("Tab elements found:", tabs.length);
tabs.forEach((tab, i) => {
  const text = tab.textContent ? tab.textContent.trim() : "";
  console.log(`Tab ${i}: "${text}" - tag: ${tab.tagName} - outerHTML:`, tab.outerHTML);
});

// 4. Filters tab check
console.log("\n4. FILTERS TAB CHECK:");
const filtersTab = document.querySelector('[data-value="filters"], button[data-value="filters"], *[aria-controls*="filters"]');
console.log("Filters tab found:", filtersTab ? "YES" : "NO");
if (filtersTab) {
  console.log("Filters tab outerHTML:", filtersTab.outerHTML);
  console.log("Filters tab text:", filtersTab.textContent ? filtersTab.textContent.trim() : "");
  console.log("Disabled attribute:", filtersTab.hasAttribute("disabled"));
}

// 5. Filter content check
console.log("\n5. FILTER CONTENT CHECK:");
const filterContent = document.querySelector('[data-testid*="filter"], *[id*="filter"]');
console.log("Filter content found:", filterContent ? "YES" : "NO");
if (filterContent) console.log("Filter content outerHTML:", filterContent.outerHTML);

// 6. Filter inputs check
console.log("\n6. FILTER INPUTS CHECK:");
const inputs = document.querySelectorAll('input[type="number"], input[placeholder*="liquidity"], input[placeholder*="risk"]');
console.log("Filter inputs found:", inputs.length);
inputs.forEach((input, i) => {
  const id = input.placeholder || input.name || input.id || "(no id)";
  console.log(`Input ${i}: "${id}" - value: "${input.value}" - outerHTML:`, input.outerHTML);
});

// 7. Filter toggles check
console.log("\n7. FILTER TOGGLES CHECK:");
const toggles = document.querySelectorAll('[role="switch"], input[type="checkbox"]');
console.log("Toggle elements found:", toggles.length);
toggles.forEach((toggle, i) => {
  const id = toggle.name || toggle.id || "(no id)";
  console.log(`Toggle ${i}: "${id}" - checked: ${toggle.checked} - outerHTML:`, toggle.outerHTML);
});

// 8. Filter buttons check
console.log("\n8. FILTER BUTTONS CHECK:");
const buttons = document.querySelectorAll('button');
const filterButtons = Array.from(buttons).filter(btn => 
  btn.textContent?.toLowerCase().includes('save') || 
  btn.textContent?.toLowerCase().includes('apply') ||
  btn.textContent?.toLowerCase().includes('filter')
);
console.log("Filter-related buttons found:", filterButtons.length);
filterButtons.forEach((btn, i) => {
  console.log(`Button ${i}: "${btn.textContent.trim()}" - disabled: ${btn.disabled} - outerHTML:`, btn.outerHTML);
});

// 9. LocalStorage check
console.log("\n9. LOCALSTORAGE CHECK:");
console.log("All localStorage keys:", Object.keys(localStorage));
const filterKeys = [];
for (let i = 0; i < localStorage.length; i++) {
  const key = localStorage.key(i);
  if (key && (key.toLowerCase().includes('filter'))) {
    filterKeys.push(key);
  }
}
console.log("Filter-related localStorage keys:", filterKeys);
filterKeys.forEach(key => {
  console.log(`${key}:`, localStorage.getItem(key));
});

// 10. Quick filters check (Dashboard)
console.log("\n10. QUICK FILTERS CHECK (Dashboard):");
if (window.location.pathname === '/' || window.location.pathname.includes('dashboard')) {
  const quickFilters = document.querySelectorAll('*[class*="bg-gray-100"], *[class*="filter"]');
  console.log("Quick filters found:", quickFilters.length);
  quickFilters.forEach((el, i) => {
    console.log(`Quick filter ${i} outerHTML:`, el.outerHTML);
  });
}

// 11. Test clicking filters tab
console.log("\n11. FILTER TAB CLICK TEST:");
if (filtersTab) {
  console.log("Attempting to simulate click on filters tab...");
  filtersTab.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  
  setTimeout(() => {
    const activeContent = document.querySelector('[data-state="active"] [data-testid*="filter"], [data-visible="true"] [data-testid*="filter"]');
    console.log("Filter content visible after simulated click:", activeContent ? "YES" : "NO");
    if (activeContent) {
      console.log("Active filter content outerHTML:", activeContent.outerHTML);
    }
  }, 1000); // extended delay for SPA rendering
} else {
  console.log("Cannot test click - no filters tab found");
}

console.log("\n=== DIAGNOSIS COMPLETE ===");
console.log("Send me this entire output to identify the exact filter problem.");