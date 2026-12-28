/** "Use less data": remembered per device, because data is a matter of the phone and its plan, not of the account. */
export const DATA_COOKIE = "ascend_data";
export type DataChoice = "low" | "full";
export const isDataChoice = (v: unknown): v is DataChoice => v === "low" || v === "full";
/** low: pictures wait for a tap. auto: nobody chose; the phone itself asked to save data. */
export type DataSaver = { low: boolean; auto: boolean };
