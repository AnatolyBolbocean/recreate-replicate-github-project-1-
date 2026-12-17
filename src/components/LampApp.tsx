"use client";

import nextDynamic from "next/dynamic";

const App = nextDynamic(() => import("@/App"), {
  ssr: false,
  loading: () => (
    <div className="app-shell">
      <div className="app-boot">
        <span className="live-dot" />
        <p>Загружаем генератор светильников…</p>
      </div>
    </div>
  ),
});

export default App;
