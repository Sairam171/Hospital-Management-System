export interface DemoAccount {
  label: string;
  role: "ADMIN" | "RECEPTIONIST" | "DOCTOR" | "PATIENT";
  email: string;
  password: string;
  department?: string;
}

/**
 * Seven development-only demonstration accounts aligned with the HMS project report.
 * Always authenticated through loginAction (bcryptjs + PostgreSQL + HS256 JWT).
 */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    label: "System Administrator",
    role: "ADMIN",
    email: "admin@hms.local",
    password: "Password@123",
  },
  {
    label: "Front Desk Receptionist",
    role: "RECEPTIONIST",
    email: "receptionist@hms.local",
    password: "Password@123",
  },
  {
    label: "Dr. Arjun Mehta (Cardiology)",
    role: "DOCTOR",
    email: "arjun.mehta@hms.local",
    password: "Password@123",
    department: "Cardiology",
  },
  {
    label: "Dr. Priya Nair (Neurology)",
    role: "DOCTOR",
    email: "priya.nair@hms.local",
    password: "Password@123",
    department: "Neurology",
  },
  {
    label: "Dr. Rohan Kulkarni (Orthopedics)",
    role: "DOCTOR",
    email: "rohan.kulkarni@hms.local",
    password: "Password@123",
    department: "Orthopedics",
  },
  {
    label: "Ananya Sharma (Patient)",
    role: "PATIENT",
    email: "ananya.sharma@hms.local",
    password: "Password@123",
  },
  {
    label: "Vikram Patel (Patient)",
    role: "PATIENT",
    email: "vikram.patel@hms.local",
    password: "Password@123",
  },
];
