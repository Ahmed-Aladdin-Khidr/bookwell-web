import {
  DirectoryApi,
  type DirectoryPage,
  type PublicClinic,
} from "@aladdin/bookwell-contract/client";
import { publicConfiguration } from "../../../core/api/configuration";
export type DirectoryFilters = { specialty: string; location: string };
export type PublicDirectoryGateway = {
  list: (
    filters: DirectoryFilters,
    after: number | undefined,
    signal: AbortSignal,
  ) => Promise<DirectoryPage>;
  profile: (slug: string, signal: AbortSignal) => Promise<PublicClinic>;
};
export function publicDirectoryGateway(): PublicDirectoryGateway {
  const api = new DirectoryApi(publicConfiguration());
  return {
    list: (filters, after, signal) =>
      api.listPublicClinics({ ...filters, after, limit: 12 }, { signal }),
    profile: (slug, signal) => api.getPublicClinic({ slug }, { signal }),
  };
}
