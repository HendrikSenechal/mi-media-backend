// ADMINISTRATOR can do everything. MANAGER can do the same except touch
// administrator accounts, make anyone an administrator, or delete or
// deactivate other managers. EDITOR edits the website. EMPLOYEE and CLIENT
// can sign in but only manage their own account: no website pages, list or
// users (routes list the roles they allow, and these two aren't in them).
export enum Role {
  ADMINISTRATOR = 'ADMINISTRATOR',
  MANAGER = 'MANAGER',
  EDITOR = 'EDITOR',
  EMPLOYEE = 'EMPLOYEE',
  CLIENT = 'CLIENT',
}

// Look of the admin webapp, chosen per account
export enum Theme {
  MIMEDIA = 'mimedia',
  HSSTUDIO = 'hsstudio',
  RED = 'red',
  GREEN = 'green',
  ORANGE = 'orange',
  PURPLE = 'purple',
}

// Light or dark webapp, or follow the device's setting
export enum ColorMode {
  LIGHT = 'light',
  DARK = 'dark',
  SYSTEM = 'system',
}
