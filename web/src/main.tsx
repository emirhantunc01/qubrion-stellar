import { Buffer } from "buffer";
import "@fontsource-variable/geist";
import "./style.css";
import { createRoot } from "react-dom/client";

Object.assign(globalThis, { Buffer });
const { App } = await import("./App");
createRoot(document.getElementById("root")!).render(<App />);
