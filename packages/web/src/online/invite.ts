/**
 * The invite link made on the stereo page. It opens the regular page, one folder up, with the game's code filled in:
 * whoever gets it may not see in stereo. Worked out from the page's own address, as the site may live in a subfolder.
 */
export const inviteLink = (code: string, stereoPage: string) => `${new URL('../', stereoPage)}#${code}`;
