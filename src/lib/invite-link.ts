/** Where an invite link leads, and the cookie that carries it through sign-up. */
export const INVITE_COOKIE = "ascend_invite";
const PATH = /^\/join\/(?:[a-f0-9]{16}(?:\?by=[A-Za-z0-9_.-]{1,40})?|challenge\/[a-f0-9]{20})$/;

/** An invite path we made ourselves, or null. Never trusts what the browser sends back. */
export function invitePath(value: string | null | undefined): string | null {
  return value && PATH.test(value) ? value : null;
}
