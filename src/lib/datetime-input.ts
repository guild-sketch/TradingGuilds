// <input type="datetime-local"> works in the browser's local time; the database stores UTC.

export const toLocalInput = (isoStr: string | null | undefined) => {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : "");
