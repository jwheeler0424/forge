
        import { createFileRoute } from "@tanstack/react-router";
        import logo from "../assets/logo.svg";
        import logoUrl from "~/assets/logo.svg?url";
        import note from "../assets/note.txt?raw";
        import appCss from "../assets/app.css?url";
        import jpgFile from "../assets/file.jpg";
import jpegFile from "../assets/file.jpeg";
import gifFile from "../assets/file.gif";
import avifFile from "../assets/file.avif";
import icoFile from "../assets/file.ico";
import mp4File from "../assets/file.mp4";
import woff2File from "../assets/file.woff2";
import pdfFile from "../assets/file.pdf";
        export const Route = createFileRoute("/")({
          head: () => ({ links: [{ rel: "stylesheet", href: appCss }] }),
          component: () => (
            <pre id="assets">{JSON.stringify({ logo, logoUrl, note, appCss, jpg: jpgFile, jpeg: jpegFile, gif: gifFile, avif: avifFile, ico: icoFile, mp4: mp4File, woff2: woff2File, pdf: pdfFile })}</pre>
          ),
        });
      