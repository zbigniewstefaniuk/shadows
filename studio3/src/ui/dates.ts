const SAVED_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const savedAt = (seconds: number) => SAVED_FORMAT.format(seconds * 1000);
