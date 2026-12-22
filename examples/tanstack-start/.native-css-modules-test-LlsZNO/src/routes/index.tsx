
      import { createFileRoute } from "@tanstack/react-router";
      import { useEffect } from "react";
      import styles from "./probe.module.css";
      export const Route = createFileRoute("/")({ component: Page });
      function Page() {
        useEffect(() => {
          const element = document.getElementById("css-module-probe");
          const style = getComputedStyle(element);
          void fetch("/observation", { method: "POST", body: JSON.stringify({
            className: element.className, exported: styles.probe,
            color: style.color, padding: style.paddingLeft,
            stylesheets: document.querySelectorAll('link[rel="stylesheet"]').length,
          }) });
        }, []);
        return <h1 id="css-module-probe" className={styles.probe}>CSS Modules</h1>;
      }
    