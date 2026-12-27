import { HttpContextToken } from '@angular/common/http';

/** Suppresses global connectivity toasts for background requests with inline error handling. */
export const SUPPRESS_CONNECTIVITY_TOAST = new HttpContextToken<boolean>(() => false);

/** Allows a feature to present its own 403 restriction without ending the PMS session. */
export const HANDLE_FORBIDDEN_INLINE = new HttpContextToken<boolean>(() => false);
