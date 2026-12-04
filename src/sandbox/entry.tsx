import "./storage-shim"; // до всех остальных импортов
import { createRoot } from "react-dom/client";
import { SandboxApp } from "./SandboxApp";

/**
 * Отдельный бандл песочницы (без Next.js): в iframe с непрозрачным origin рантайм Next
 * падает на sessionStorage. Собирается scripts/build-sandbox.mjs в public/sandbox/app.js.
 */
createRoot(document.getElementById("root")!).render(<SandboxApp />);
