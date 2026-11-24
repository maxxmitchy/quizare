# QUIZARE — Route Access & Authorization Policy

Status: Security implementation specification.
Purpose: Prevent unauthorized workspace access while preserving public discovery and eligible participation.

## 1. Security rule

Frontend route guards improve navigation and user experience; they are not a security boundary. Sensitive API operations must verify Firebase ID tokens and enforce authorization on the trusted backend. Firestore rules continue to deny unauthorized client reads/writes.

A hidden navigation item is not authorization. A React view check is not authorization. The backend is authoritative.

## 2. Route policy matrix

| View / action | Anonymous | Signed-in participant | Creator | Reviewer | Moderator | Admin |
|---|---|---|---|---|---|---|
| Discover / Discover | Allow | Allow | Allow | Allow | Allow | Allow |
| Public quiz details | Public eligible metadata | Allow | Allow | Allow | Allow | Allow |
| Register | Sign-in required | Verified + eligible | Verified + eligible | Verified + eligible | Verified + eligible | Verified + eligible |
| Live Discover | Deny | Own eligible registered attempt | Same participant rules | Same | Same | Same |
| Results | Public/finalized only | Own + public finalized | Same | Same | Same | Same |
| Create wizard | Deny | Allow after required verification | Allow | Allow | Allow | Allow |
| Creator pipeline | Deny | Own records only | Own records only | Own records only | Own + explicitly authorized scope | Authorized admin scope |
| Reviewer workspace | Deny | Deny unless assigned or global REVIEWER/ADMIN | Same | Assigned work | Assigned work or separately authorized elevated scope | Admin review scope |
| Moderator workspace | Deny | Deny | Deny unless assigned | Deny unless assigned | Assigned/global scope | Global moderation scope |
| Discussions browse | Public where supported | Allow | Allow | Allow | Allow | Allow |
| Post/reply/follow/report | Deny | Allow | Allow | Allow | Allow | Allow |
| My Dashboard / Profile | Deny | Own account | Own account | Own account | Own account | Own account + explicit admin tools |
| Governance console | Deny | Deny | Deny | Deny | Moderator capabilities | Admin capabilities |

Role interpretation:
- Any authenticated account may create a quiz under current product rules; verified email is required before trusted quiz creation.
- Individual reviewer/moderator assignment is a resource-level permission. It is not the same as a global REVIEWER or MODERATOR claim.
- Global claims grant only their corresponding global capabilities.
- ADMIN is not implied by creator/reviewer/moderator status.
- Suspension blocks protected actions and must be enforced by the backend.

## 3. Client-side route guard requirements

Centralize access policy in one well-tested policy function. Do not scatter inconsistent checks across components.

The guard must:
1. Wait for Firebase auth and trusted profile/claims hydration.
2. Deny access while auth is unresolved; protected content must not flash.
3. Require authentication for Create, My Dashboard and Profile.
4. Require verified email before entering Create if all quiz API operations already require verified email.
5. Require a global claim or actual assigned resource for reviewer/moderator views.
6. Require ADMIN or MODERATOR for governance console, then restrict tabs/actions individually.
7. Preserve public Discover and eligible public details.
8. Redirect unauthorized visitors to Discover and show a concise sign-in/access message.
9. Return to requested destination after sign-in only if still authorized.
10. Re-check after sign-out, token refresh, role revocation and suspension.

## 4. Component-level defense

- CreatorWorkspace must not render wizard or draft data unless route policy is satisfied.
- ReviewModerationView distinguishes assigned reviewer access from moderator access; global role checks alone are insufficient.
- AdminConsoleView retains per-capability checks for every tab/action.
- My Dashboard and Profile remain scoped to the signed-in UID; public profile discovery is not implemented by this route.
- LiveDiscoverView verifies eligible registration/attempt before rendering or submitting.
- Auth and navigation controls do not expose privileged actions.

## 5. Backend and data enforcement

Maintain and test Firebase ID-token verification and revocation, verified-email enforcement, server-side role and assignment checks, suspension checks, conflict-of-interest rules, answer-key isolation, private invitation secrecy and Firestore rules denying client lifecycle/governance writes.

API tests must cover 401 unauthenticated, 403 unauthorized/suspended and authorized success.

## 6. Sign-out requirements

- Sign out is visible from Account on desktop and mobile.
- It calls Firebase Auth signOut, clears user-specific in-memory workspace state and returns to public Discover.
- Protected views cannot remain visible or be reached through stale state after sign-out.
- Show concise confirmation and expose Sign in again.
- Test the complete sign-out lifecycle.

## 7. Required security test matrix

Test anonymous, unverified participant, verified participant, assigned reviewer without global claim, unassigned participant, assigned moderator without global claim, unassigned reviewer, moderator attempting admin-only actions, admin, suspended account, role revoked during active session, and sign-out from a protected view.

Expected behavior must be explicit: public, sign-in redirect, forbidden or allowed. Protected content must never flash before authorization completes.
