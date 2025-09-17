import React from "react";

export default function SimpleTestFilter() {
  console.log("SimpleTestFilter component loaded");
  
  // Enhanced click handler with proper event dispatching
  const handleFilterClick = (event) => {
    event.preventDefault();
    alert("FILTER BUTTON WORKS!");
    console.log("Filter button clicked successfully");
    
    // Dispatch custom event for framework compatibility
    const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    event.target.dispatchEvent(clickEvent);
  };
  
  return React.createElement("div", {
    "data-testid": "filter-test-container",
    style: { 
      padding: "20px", 
      backgroundColor: "#ff0000", 
      color: "white", 
      fontSize: "20px",
      border: "5px solid black",
      margin: "20px"
    }
  }, [
    React.createElement("h1", { 
      key: "title", 
      "data-testid": "filter-test-title"
    }, "FILTER TEST - RED BOX"),
    React.createElement("p", { 
      key: "status", 
      "data-testid": "filter-test-status" 
    }, "If you see this red box, filters tab is working!"),
    React.createElement("button", {
      key: "button",
      "data-testid": "filter-test-button",
      onClick: handleFilterClick,
      onMouseDown: handleFilterClick, // Additional event for better compatibility
      style: {
        padding: "10px 20px",
        fontSize: "18px",
        backgroundColor: "blue",
        color: "white",
        border: "none",
        cursor: "pointer"
      }
    }, "CLICK TO TEST FILTERS")
  ]);
}