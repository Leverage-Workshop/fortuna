// Settings types and limits shared by the Server Actions and the client form. No server imports,
// so the browser bundle stays free of database code.

export const PRESET_NAME_MAX = 60;

export type FieldErrors = Partial<Record<string, string[]>>;

/** What every settings Server Action returns: only what the form renders, never raw rows. */
export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: FieldErrors };
