export type AuthenticationOptions = {
  providers: { id: string; name: string; description: string; path: string }[];
  csrf: boolean;
  privateAccess: boolean;
};
