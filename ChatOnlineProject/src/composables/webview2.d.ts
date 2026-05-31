// src/webview2.d.ts

interface Window {
  chrome?: {
    webview?: {
      postMessage: (message: any) => void;
      addEventListener: (
        type: 'message',
        listener: (event: WebView2MessageEvent) => void
      ) => void;
      removeEventListener: (
        type: 'message',
        listener: (event: WebView2MessageEvent) => void
      ) => void;
    };
  };
}

interface WebView2MessageEvent {
  data: any; // 如果你后端发送的都是固定的JSON结构，这里可以写成具体的 Interface
}