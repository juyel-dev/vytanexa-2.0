/**
 * Lockout guards for admin account edits. Roles are the only way to reach the admin-management
 * screen, so changing your own role (or removing the last active super_admin) can leave nobody
 * able to undo it except through the database.
 */
export type LockoutInput = {
  actorId: string;
  targetId: string;
  existing: { role: string; is_active: boolean };
  change: { role?: string; is_active?: boolean };
  /** Active super_admins other than the target. */
  otherActiveSuperAdmins: number;
};

/** Returns a Bengali error message when the change must be refused, otherwise null. */
export function lockoutProblem(i: LockoutInput): string | null {
  const roleChanges = i.change.role !== undefined && i.change.role !== i.existing.role;
  if (i.actorId === i.targetId && roleChanges) {
    return 'নিজের রোল নিজে বদলানো যাবে না — অন্য একজন super_admin দিয়ে বদলান';
  }
  if (i.actorId === i.targetId && i.change.is_active === false) {
    return 'নিজের অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না';
  }
  const wasActiveSuper = i.existing.role === 'super_admin' && i.existing.is_active;
  const losesSuper = roleChanges && i.change.role !== 'super_admin';
  const deactivated = i.change.is_active === false;
  if (wasActiveSuper && (losesSuper || deactivated) && i.otherActiveSuperAdmins === 0) {
    return 'এটিই শেষ সক্রিয় super_admin — অন্তত একজন থাকতে হবে';
  }
  return null;
}
