import type { Database } from "@/server/db/database.types";

export type AppRole = Database["public"]["Enums"]["app_role"];

/** The signed-in person, by our own id (never the sign-in provider's). */
export type CurrentUser = {
  id: string;
  displayName: string;
  roles: AppRole[];
};
