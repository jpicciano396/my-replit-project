import { useState } from "react";

export default function TestingFilters() {
  const [count, setCount] = useState(0);
  const [message, setMessage] = useState("Filters not tested yet");

  const testFilter = () => {
    setCount(count + 1);
    setMessage(`Filter test ${count + 1} - WORKING!`);
    console.log(`TEST ${count + 1}: Filter button clicked successfully`);
    alert(`Filter test ${count + 1} successful!`);
  };

  return (
    <div style={{ 
      padding: '20px', 
      border: '3px solid red', 
      backgroundColor: 'yellow', 
      color: 'black',
      margin: '10px'
    }}>
      <h1 style={{ fontSize: '24px', fontWeight: 'bold' }}>
        FILTER TEST COMPONENT
      </h1>
      
      <p style={{ fontSize: '18px', margin: '10px 0' }}>
        Status: {message}
      </p>
      
      <p style={{ fontSize: '16px' }}>
        Click count: {count}
      </p>
      
      <button 
        onClick={testFilter}
        style={{
          fontSize: '20px',
          padding: '15px 30px',
          backgroundColor: 'green',
          color: 'white',
          border: 'none',
          borderRadius: '5px',
          cursor: 'pointer',
          margin: '10px 0'
        }}
      >
        TEST FILTER BUTTON
      </button>
      
      <div style={{ marginTop: '20px', fontSize: '14px' }}>
        If you can see this component and click the button, 
        the filters tab is working. Check console for logs.
      </div>
    </div>
  );
}