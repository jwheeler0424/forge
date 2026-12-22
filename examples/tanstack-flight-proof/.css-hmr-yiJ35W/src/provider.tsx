import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Reports } from "./counter";
import { Theme } from "../theme";
export const renderFlight = () => renderServerComponent(<><Reports/><Theme/></>);