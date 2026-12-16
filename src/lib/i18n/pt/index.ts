import type { Messages } from "../translate";
import common from "./common";
import db from "./db";
import notifications from "./notifications";

/** European Portuguese. One file per part of the app; later files win where a sentence repeats. */
const pt: Messages = { ...common, ...db, ...notifications };
export default pt;
