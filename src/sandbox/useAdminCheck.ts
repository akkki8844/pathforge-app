/** The sandbox's stand-in for src/hooks/useAdminCheck.ts: the demo student is never an admin. */
export function useAdminCheck() {
  return { isAdmin: false, loading: false };
}

export default useAdminCheck;
