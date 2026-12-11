import { useState, useEffect } from 'react';

const WindowSizePage = () => {
  const [width, setWidth] = useState(window.innerWidth);
  const [height, setHeight] = useState(window.innerHeight);

  useEffect(() => {
    const handleResize = () => {
      setWidth(window.innerWidth);
      setHeight(window.innerHeight);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  return (
    <div>
      <p>ウィンドウの幅: {width}px</p>
      <p>ウィンドウの高さ: {height}px</p>
    </div>
  )
};

export default WindowSizePage;
