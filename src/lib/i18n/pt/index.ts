import type { Messages } from "../translate";
import common from "./common";
import db from "./db";
import home from "./home";
import { legacy } from "./legacy";
import library from "./library";
import money from "./money";
import notifications from "./notifications";
import premium from "./premium";
import programmes from "./programmes";
import growth from "./growth";
import angola from "./angola";
import offline from "./offline";
import simple from "./simple";
import secondMonth from "./second-month";
import proof from "./proof";
import recap from "./recap";
import publicPages from "./public";
import social from "./social";
import work from "./work";

/** European Portuguese. One file per part of the app; later files win where a sentence repeats. */
const pt: Messages = { ...legacy, ...common, ...db, ...notifications, ...publicPages, ...social, ...home, ...work, ...library, ...premium, ...money, ...programmes, ...proof, ...growth, ...recap, ...angola, ...offline, ...simple, ...secondMonth };
export default pt;
