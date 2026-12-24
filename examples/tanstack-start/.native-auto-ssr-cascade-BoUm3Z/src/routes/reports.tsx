import { createFileRoute } from "@tanstack/react-router";
import { Boundary } from "../error-view";
import { View } from "../main-view";
export const Route = createFileRoute("/reports")({ codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: Boundary });