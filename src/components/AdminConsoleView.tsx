import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Shield, Users } from 'lucide-react';
import { BRAND_CONFIG, formatMinorCurrency } from '../config/brand';
import { useQuizare } from '../services/QuizareContext';
import type { AuditLogEntry } from '../types/domain';
import { MasterQuestionAdminPanel } from './MasterQuestionAdminPanel';
import { QuestionTaxonomyManager } from './QuestionTaxonomyManager';
import { LearnStudioPanel } from './LearnStudioPanel';
import { AdminContentTrashPanel } from './AdminContentTrashPanel';
import {
  fetchAdminUsers, updateMemberRoles, setMemberSuspension, fetchCategoryProposals, setHomepageFeaturedQuiz,
  decideCategoryProposal,
  fetchAdminTransactions, fetchProgressionRulesets, fetchProgressionAdminStatus, createProgressionRuleset, activateProgressionRuleset, disableProgression, enableProgression, processFinalizedQuizProgression, fetchProgressionAccount, adjustProgressionPoints, reverseProgressionAward,
  fetchAdminRewardPayouts, releaseAdminRewardPayout, requeryAdminRewardPayout,
  fetchAdminRewardRefunds, expireRewardChallenges, releaseAdminRewardRefund, confirmAdminRewardRefund, fetchAdminRewardReconciliation, fetchAdminCampaignOversight,
  fetchAdminRewardDisputes, decideAdminRewardDispute, fetchAdminRewardObligations, fetchAdminAuditHistoryPage,
  fetchOperationsDiagnostics,
  type ApiProgressionAccount, type ApiAdminUser, type ApiCategoryProposal, type ApiAdminTransaction, type ApiProgressionRuleset, type ApiRewardPayoutQueueItem, type ApiRewardRefundQueueItem, type ApiRewardReconciliationPage, type ApiCampaignOversightPage, type ApiRewardDispute, type ApiRewardObligation, type ApiOperationsDiagnostics,
} from '../services/quizareApi';

type ManagedRole = ApiAdminUser['roles'][number];

const MANAGED_ROLES: ManagedRole[] = ['REVIEWER', 'MODERATOR', 'ADMIN'];

export const AdminConsoleView: React.FC = () => {
  const { currentUser, quizzes, isFirebaseAuthenticated, setAuthModalOpen } = useQuizare();
  const currentUserId = currentUser?.uid ?? null;
  const isAdmin = isFirebaseAuthenticated && (currentUser?.roles.includes('ADMIN') ?? false);
  const isModerator = isFirebaseAuthenticated && (currentUser?.roles.includes('MODERATOR') ?? false);
  const isReviewer = isFirebaseAuthenticated && (currentUser?.roles.includes('REVIEWER') ?? false) && !isModerator && !isAdmin;
  const [tab, setTab] = useState<'users' | 'categories' | 'transactions' | 'audit' | 'progression' | 'master-questions' | 'question-taxonomy' | 'homepage' | 'reward-payouts' | 'reward-refunds' | 'reward-operations' | 'reward-reconciliation' | 'campaign-oversight' | 'disputes' | 'obligations' | 'operations-diagnostics' | 'learn-studio' | 'content-trash'>(isReviewer ? 'master-questions' : 'users');
  const [opsDiagnostics, setOpsDiagnostics] = useState<ApiOperationsDiagnostics | null>(null);
  const [members, setMembers] = useState<ApiAdminUser[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberNextCursor, setMemberNextCursor] = useState<string | null>(null);
  const [proposals, setProposals] = useState<ApiCategoryProposal[]>([]);
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryStatus, setCategoryStatus] = useState('');
  const [proposalNextCursor, setProposalNextCursor] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditLogEntry[]>([]);
  const [transactions, setTransactions] = useState<ApiAdminTransaction[]>([]);
  const [transactionSearch, setTransactionSearch] = useState('');
  const [transactionStatus, setTransactionStatus] = useState('');
  const [transactionProvider, setTransactionProvider] = useState('');
  const [transactionNextCursor, setTransactionNextCursor] = useState<string | null>(null);
  const [rewardPayouts, setRewardPayouts] = useState<ApiRewardPayoutQueueItem[]>([]);
  const [rewardRefunds, setRewardRefunds] = useState<ApiRewardRefundQueueItem[]>([]);
  const [rewardReconciliation, setRewardReconciliation] = useState<ApiRewardReconciliationPage | null>(null);
  const [campaignOversight, setCampaignOversight] = useState<ApiCampaignOversightPage | null>(null);
  const [disputes, setDisputes] = useState<ApiRewardDispute[]>([]);
  const [disputeNextCursor, setDisputeNextCursor] = useState<string | null>(null);
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [disputeBusyId, setDisputeBusyId] = useState<string | null>(null);
  const [obligations, setObligations] = useState<ApiRewardObligation[]>([]);
  const [obligationNextCursor, setObligationNextCursor] = useState<string | null>(null);
  const [auditNextCursor, setAuditNextCursor] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditActorId, setAuditActorId] = useState('');
  const [auditTargetId, setAuditTargetId] = useState('');
  const [refundBusyQuizId, setRefundBusyQuizId] = useState<string | null>(null);
  const [refundMessage, setRefundMessage] = useState("");
  const [expirySweepCursor, setExpirySweepCursor] = useState<string | null>(null);
  const [payoutBusyQuizId, setPayoutBusyQuizId] = useState<string | null>(null);
  const [payoutMessage, setPayoutMessage] = useState('');
  const [rulesets, setRulesets] = useState<ApiProgressionRuleset[]>([]);
  const [progressionEnabled, setProgressionEnabled] = useState(false);
  const [progressionActiveRulesetId, setProgressionActiveRulesetId] = useState<string | null>(null);
  const [rulesetJson, setRulesetJson] = useState('');
  const [processQuizId, setProcessQuizId] = useState('');
  const [progressionAccountUid, setProgressionAccountUid] = useState('');
  const [progressionAccount, setProgressionAccount] = useState<ApiProgressionAccount | null>(null);
  const [adjustmentPoints, setAdjustmentPoints] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustmentRequestKey, setAdjustmentRequestKey] = useState('');
  const [reversalReason, setReversalReason] = useState('');
  const [reversalRequestKey, setReversalRequestKey] = useState('');
  const [progressionMessage, setProgressionMessage] = useState('');
  const [featuredQuizId, setFeaturedQuizId] = useState('');
  const [featuredQuizMessage, setFeaturedQuizMessage] = useState('');
  const [featuredQuizBusy, setFeaturedQuizBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setMemberSearch(''); setCategorySearch(''); setCategoryStatus('');
    setTransactionSearch(''); setTransactionStatus(''); setTransactionProvider('');
    setAuditSearch(''); setAuditAction(''); setAuditActorId(''); setAuditTargetId('');
    setBusy(true); setError('');
    try {
      if (!currentUserId || !isFirebaseAuthenticated) return;
      if (isReviewer) {
        setMembers([]); setProposals([]); setAudit([]); setTransactions([]); setRulesets([]); setRewardPayouts([]); setRewardRefunds([]); setRewardReconciliation(null); setCampaignOversight(null); setDisputes([]); setObligations([]);
        return;
      }
      if (!isAdmin) {
        const [nextProposals, nextOps] = await Promise.all([
          fetchCategoryProposals(),
          fetchOperationsDiagnostics().catch(() => null),
        ]);
        setProposals(nextProposals.proposals); setProposalNextCursor(nextProposals.nextCursor);
        setOpsDiagnostics(nextOps);
        setMembers([]); setAudit([]); setTransactions([]); setRewardPayouts([]); setRewardRefunds([]); setDisputes([]); setObligations([]);
        return;
      }
      const [nextMembers, nextProposals, nextAudit, nextTransactions, nextRulesets, progressionStatus, nextRewardPayouts, nextRewardRefunds, nextRewardReconciliation, nextCampaignOversight, nextDisputes, nextObligations, nextOps] = await Promise.all([fetchAdminUsers(), fetchCategoryProposals(), fetchAdminAuditHistoryPage(), fetchAdminTransactions(), fetchProgressionRulesets(), fetchProgressionAdminStatus(), fetchAdminRewardPayouts(), fetchAdminRewardRefunds(), fetchAdminRewardReconciliation(), fetchAdminCampaignOversight(), fetchAdminRewardDisputes(), fetchAdminRewardObligations(), fetchOperationsDiagnostics().catch(() => null)]);
      setMembers(nextMembers.users); setMemberNextCursor(nextMembers.nextCursor); setProposals(nextProposals.proposals); setProposalNextCursor(nextProposals.nextCursor); setAudit(nextAudit.entries); setAuditNextCursor(nextAudit.nextCursor);
      setTransactions(nextTransactions.transactions); setTransactionNextCursor(nextTransactions.nextCursor); setRulesets(nextRulesets); setRewardPayouts(nextRewardPayouts); setRewardRefunds(nextRewardRefunds); setRewardReconciliation(nextRewardReconciliation); setCampaignOversight(nextCampaignOversight); setDisputes(nextDisputes.disputes); setDisputeNextCursor(nextDisputes.nextCursor); setObligations(nextObligations.rows); setObligationNextCursor(nextObligations.nextCursor);
      setOpsDiagnostics(nextOps);
      setProgressionEnabled(progressionStatus.enabled); setProgressionActiveRulesetId(progressionStatus.activeRulesetId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load trusted administration data.');
    } finally { setBusy(false); }
  }, [currentUserId, isAdmin, isFirebaseAuthenticated, isReviewer]);

  useEffect(() => {
    if (isFirebaseAuthenticated && currentUserId && (isAdmin || isModerator)) void refresh();
  }, [currentUserId, isAdmin, isModerator, isFirebaseAuthenticated, refresh]);

  useEffect(() => {
    setFeaturedQuizId(quizzes.find((quiz) => quiz.featuredOnHome)?.id ?? '');
  }, [quizzes]);

  useEffect(() => {
    if (isReviewer) setTab('master-questions');
    else if (isModerator && !isAdmin) setTab('categories');
  }, [currentUserId, isAdmin, isModerator, isReviewer]);

  if (!currentUser || (!isAdmin && !isModerator && !isReviewer)) {
    return (
      <main className="mx-auto max-w-[800px] px-4 py-16 text-center space-y-4">
        <Lock className="mx-auto h-8 w-8 text-neutral-400" />
        <h1 className="font-display text-xl font-semibold text-neutral-950 dark:text-white">Governance access required</h1>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">This workspace is available to accounts with an active reviewer, moderator or administrator claim.</p>
        <button type="button" onClick={() => setAuthModalOpen(true)} className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950">Open Account</button>
      </main>
    );
  }

  const searchCategoryProposals = async () => {
    setBusy(true); setError('');
    try {
      const page = await fetchCategoryProposals({ q: categorySearch.trim(), status: categoryStatus.trim() });
      setProposals(page.proposals); setProposalNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to search category proposals.'); }
    finally { setBusy(false); }
  };

  const loadMoreCategoryProposals = async () => {
    if (!proposalNextCursor) return;
    setBusy(true); setError('');
    try {
      const page = await fetchCategoryProposals({
        q: categorySearch.trim(), status: categoryStatus.trim(), cursor: proposalNextCursor,
      });
      setProposals((previous) => [...previous, ...page.proposals]); setProposalNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load more category proposals.'); }
    finally { setBusy(false); }
  };

  const searchMembers = async () => {
    setBusy(true); setError('');
    try {
      const page = await fetchAdminUsers({ q: memberSearch.trim() });
      setMembers(page.users); setMemberNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to search the member directory.'); }
    finally { setBusy(false); }
  };

  const loadMoreMembers = async () => {
    if (!memberNextCursor) return;
    setBusy(true); setError('');
    try {
      const page = await fetchAdminUsers({ q: memberSearch.trim(), cursor: memberNextCursor });
      setMembers((previous) => [...previous, ...page.users]); setMemberNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load more members.'); }
    finally { setBusy(false); }
  };

  const searchTransactions = async () => {
    setBusy(true); setError('');
    try {
      const page = await fetchAdminTransactions({
        q: transactionSearch.trim(), status: transactionStatus.trim(), provider: transactionProvider.trim(),
      });
      setTransactions(page.transactions); setTransactionNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to search transactions.'); }
    finally { setBusy(false); }
  };

  const loadMoreTransactions = async () => {
    if (!transactionNextCursor) return;
    setBusy(true); setError('');
    try {
      const page = await fetchAdminTransactions({
        q: transactionSearch.trim(), status: transactionStatus.trim(), provider: transactionProvider.trim(),
        cursor: transactionNextCursor,
      });
      setTransactions((previous) => [...previous, ...page.transactions]); setTransactionNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load more transactions.'); }
    finally { setBusy(false); }
  };

  const changeRole = async (member: ApiAdminUser, role: ManagedRole) => {
    if (!MANAGED_ROLES.includes(role)) return;
    const next = (member.roles.includes(role) ? member.roles.filter((item) => item !== role) : [...member.roles, role]) as ApiAdminUser['roles'];
    const reason = window.prompt(`Explain why ${role} access should be ${member.roles.includes(role) ? 'revoked from' : 'granted to'} ${member.displayName} (minimum 8 characters):`) ?? '';
    if (reason.trim().length < 8) return;
    if (!window.confirm(`Confirm privileged role change for ${member.displayName}? New roles: ${next.join(', ') || 'none'}.`)) return;
    try { await updateMemberRoles(member.uid, next, reason.trim()); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update role assignment.'); }
  };

  const changeSuspension = async (member: ApiAdminUser) => {
    const suspended = !member.suspended;
    const reason = suspended ? window.prompt('Reason for suspension (minimum 8 characters):') ?? '' : '';
    if (suspended && reason.trim().length < 8) return;
    if (!window.confirm(`Confirm ${suspended ? 'suspension' : 'reinstatement'} of ${member.displayName}?`)) return;
    try { await setMemberSuspension(member.uid, suspended, reason.trim()); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update account status.'); }
  };

  const decideProposal = async (proposal: ApiCategoryProposal, decision: 'APPROVED' | 'REJECTED') => {
    const note = window.prompt('Moderation reason (minimum 8 characters):') ?? '';
    if (note.trim().length < 8) return;
    if (!window.confirm(`Confirm ${decision.toLowerCase()} for category “${proposal.name}”?`)) return;
    try { await decideCategoryProposal(proposal.id, decision, note.trim()); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save category decision.'); }
  };

  const saveRuleset = async () => {
    try {
      const parsed: unknown = JSON.parse(rulesetJson);
      const result = await createProgressionRuleset(parsed);
      setProgressionMessage(result.message);
      setRulesetJson('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save progression ruleset. Check the JSON and try again.');
    }
  };

  const activateRuleset = async (ruleset: ApiProgressionRuleset) => {
    const reason = window.prompt(`Explain why progression ruleset "${ruleset.name}" should be activated (minimum 8 characters):`) ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm(`Activate progression ruleset "${ruleset.name}" (${ruleset.version})? This enables its configured points and milestone rules for subsequent finalized quizzes.`)) return;
    try {
      await activateProgressionRuleset(ruleset.id, reason.trim());
      setProgressionMessage(`Activated ${ruleset.name}.`);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to activate progression ruleset.'); }
  };

  const turnOnProgression = async () => {
    const reason = window.prompt("Explain why progression awards should be re-enabled (minimum 8 characters):") ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm('Re-enable progression using the currently active ruleset? New finalized quizzes will receive its configured awards.')) return;
    try { await enableProgression(reason.trim()); setProgressionMessage('Progression awards enabled.'); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to enable progression.'); }
  };

  const turnOffProgression = async () => {
    const reason = window.prompt("Explain why new progression awards should be disabled (minimum 8 characters):") ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm('Disable new progression awards? Existing points and milestones will be preserved.')) return;
    try { await disableProgression(reason.trim()); setProgressionMessage('Progression awards disabled. Historical records were preserved.'); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to disable progression.'); }
  };

  const inspectProgressionAccount = async () => {
    try { setProgressionAccount(await fetchProgressionAccount(progressionAccountUid.trim())); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load participant progression.'); }
  };

  const submitPointsAdjustment = async () => {
    const pointsDelta = Number(adjustmentPoints);
    if (!Number.isSafeInteger(pointsDelta) || pointsDelta === 0 || adjustmentReason.trim().length < 8) {
      setError('Enter a non-zero whole-number adjustment and a reason of at least eight characters.');
      return;
    }
    try {
      const requestKey = adjustmentRequestKey || crypto.randomUUID();
      setAdjustmentRequestKey(requestKey);
      await adjustProgressionPoints(progressionAccountUid.trim(), pointsDelta, adjustmentReason.trim(), requestKey);
      setProgressionMessage('Points adjustment recorded in the append-only ledger.');
      setAdjustmentPoints(''); setAdjustmentReason(''); setAdjustmentRequestKey('');
      setProgressionAccount(await fetchProgressionAccount(progressionAccountUid.trim()));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to adjust participant points.'); }
  };

  const reverseAward = async (entryId: string) => {
    if (reversalReason.trim().length < 8) {
      setError('Enter a reason of at least eight characters before reversing an award.');
      return;
    }
    try {
      const requestKey = reversalRequestKey || `reverse_${crypto.randomUUID()}`;
      setReversalRequestKey(requestKey);
      await reverseProgressionAward(entryId, reversalReason.trim(), requestKey);
      setProgressionMessage('A compensating points reversal was recorded. Verified quiz counts and milestone history were left unchanged.');
      setReversalReason('');
      setReversalRequestKey('');
      setProgressionAccount(await fetchProgressionAccount(progressionAccountUid.trim()));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to reverse the progression award.'); }
  };

  const processQuiz = async () => {
    try {
      const result = await processFinalizedQuizProgression(processQuizId.trim());
      setProgressionMessage(result.message);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to process finalized quiz progression.'); }
  };


  const loadNextCampaignOversightPage = async () => {
    const cursor = campaignOversight?.nextCursor;
    if (!cursor) return;
    setBusy(true); setError('');
    try {
      setCampaignOversight(await fetchAdminCampaignOversight(cursor));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load the next campaign oversight page.');
    } finally { setBusy(false); }
  };

  const loadNextDisputePage = async () => {
    if (!disputeNextCursor) return;
    setBusy(true); setError('');
    try { const page = await fetchAdminRewardDisputes(disputeNextCursor); setDisputes((previous) => [...previous, ...page.disputes]); setDisputeNextCursor(page.nextCursor); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load more disputes.'); }
    finally { setBusy(false); }
  };

  const decideDispute = async (item: ApiRewardDispute, outcome: 'UPHELD' | 'OVERTURNED' | 'DISMISSED') => {
    const note = (disputeNotes[item.id] ?? '').trim();
    if (note.length < 12) { setError('Add a decision reason of at least 12 characters.'); return; }
    if (!window.confirm('Record the independent ' + outcome.toLowerCase().replaceAll('_', ' ') + ' decision for this dispute? The decision will be retained in the case history.')) return;
    setDisputeBusyId(item.id); setError('');
    try { await decideAdminRewardDispute(item.id, outcome, note); setDisputeNotes((previous) => ({ ...previous, [item.id]: '' })); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to record the dispute decision.'); }
    finally { setDisputeBusyId(null); }
  };

  const loadNextObligationPage = async () => {
    if (!obligationNextCursor) return;
    setBusy(true); setError('');
    try { const page = await fetchAdminRewardObligations(obligationNextCursor); setObligations((previous) => [...previous, ...page.rows]); setObligationNextCursor(page.nextCursor); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load more reward obligations.'); }
    finally { setBusy(false); }
  };

  const searchAuditHistory = async (cursor?: string | null, append = false) => {
    setBusy(true); setError('');
    try {
      const page = await fetchAdminAuditHistoryPage({ q: auditSearch.trim(), action: auditAction.trim(), actorId: auditActorId.trim(), targetId: auditTargetId.trim(), cursor });
      setAudit((previous) => append ? [...previous, ...page.entries] : page.entries); setAuditNextCursor(page.nextCursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to search audit history.'); }
    finally { setBusy(false); }
  };

  const releaseRewardPayout = async (item: ApiRewardPayoutQueueItem) => {
    const reason = window.prompt(`Explain why the ${formatMinorCurrency(item.amountMinor, item.currency)} reward should be released to ${item.winnerName} (minimum 8 characters):`) ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm(`Confirm the one permitted payout request for “${item.title}”? Provider acceptance is not proof of settlement.`)) return;
    setPayoutBusyQuizId(item.quizId); setPayoutMessage(''); setError('');
    try {
      const result = await releaseAdminRewardPayout(item.quizId, reason.trim());
      setPayoutMessage(result.message);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to release the reward payout.'); }
    finally { setPayoutBusyQuizId(null); }
  };

  const requeryRewardPayout = async (item: ApiRewardPayoutQueueItem) => {
    const reason = window.prompt("Explain why this existing payout needs provider reconciliation (minimum 8 characters):") ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm("Query the provider for the existing payout reference? This will not submit another transfer.")) return;
    setPayoutBusyQuizId(item.quizId); setPayoutMessage(''); setError('');
    try {
      const result = await requeryAdminRewardPayout(item.quizId, reason.trim());
      setPayoutMessage(result.message);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to reconcile the reward payout.'); }
    finally { setPayoutBusyQuizId(null); }
  };

  const sweepRewardExpiry = async () => {
    setRefundBusyQuizId('expiry-sweep'); setRefundMessage(''); setError('');
    try {
      let cursor = expirySweepCursor;
      let scanned = 0; let expired = 0; let waitingForScoring = 0; let protectedClaims = 0;
      let pages = 0;
      do {
        const result = await expireRewardChallenges(cursor);
        scanned += result.scanned; expired += result.expired;
        waitingForScoring += result.waitingForScoring; protectedClaims += result.protectedClaims;
        cursor = result.nextCursor;
        pages += 1;
      } while (cursor && pages < 10);
      setExpirySweepCursor(cursor);
      setRefundMessage('Expiry sweep scanned ' + scanned + ': expired ' + expired + ', waiting for scoring ' + waitingForScoring + ', protected winner claims ' + protectedClaims + (cursor ? '. More challenges remain; run the sweep again to continue.' : '. All challenge pages have been checked.'));
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to process Reward Challenge expiry.'); }
    finally { setRefundBusyQuizId(null); }
  };

  const releaseRewardRefund = async (item: ApiRewardRefundQueueItem) => {
    const reason = window.prompt("Explain why this expired, unclaimed Reward Challenge should be refunded (minimum 8 characters):") ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm('Request a full refund of ' + formatMinorCurrency(item.amountMinor, item.currency) + ' for “' + item.title + '”? The provider response will remain pending until independently verified.')) return;
    setRefundBusyQuizId(item.quizId); setRefundMessage(''); setError('');
    try { const result = await releaseAdminRewardRefund(item.quizId, reason.trim()); setRefundMessage(result.message); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to request the reward refund.'); }
    finally { setRefundBusyQuizId(null); }
  };

  const confirmRewardRefund = async (item: ApiRewardRefundQueueItem) => {
    const evidenceReference = window.prompt('Enter the TransactPay provider evidence/reference confirming the refund has actually settled:') ?? '';
    if (!evidenceReference.trim()) return;
    const note = window.prompt('Explain the independent provider verification (minimum 12 characters):') ?? '';
    if (note.trim().length < 12) return;
    if (!window.confirm('Confirm that you personally checked the provider evidence and that another administrator requested this refund? This will mark the creator refund as settled.')) return;
    setRefundBusyQuizId(item.quizId); setRefundMessage(''); setError('');
    try { const result = await confirmAdminRewardRefund(item.quizId, evidenceReference.trim(), note.trim()); setRefundMessage(result.message); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to confirm the refund. A different administrator may be required.'); }
    finally { setRefundBusyQuizId(null); }
  };
  const payoutAttention = rewardPayouts.filter((item) =>
    Boolean(item.payout && ['PENDING', 'PROCESSING', 'RECONCILIATION_REQUIRED', 'FAILED'].includes(item.payout.status))
  );
  const refundAttention = rewardRefunds.filter((item) =>
    Boolean(item.refund && ['PENDING', 'REFUND_PENDING', 'RECONCILIATION_REQUIRED'].includes(item.refund.status))
  );
  const payoutReady = rewardPayouts.filter((item) => !item.payout && item.beneficiary?.verified && item.fundingStatus === 'VERIFIED' && item.rewardStatus === 'AWARDED');
  const refundReady = rewardRefunds.filter((item) => item.eligible && !item.refund);
  const rewardAttention = [
    ...payoutAttention.map((item) => ({ id: item.quizId, title: item.title, type: 'Payout', status: item.payout?.status ?? 'UNKNOWN', amount: item.amountMinor, currency: item.currency })),
    ...refundAttention.map((item) => ({ id: item.quizId, title: item.title, type: 'Refund', status: item.refund?.status ?? 'UNKNOWN', amount: item.amountMinor, currency: item.currency })),
  ];
  const categoryTab = { id: 'categories' as const, label: `Category proposals (${proposals.filter((item) => item.status === 'PENDING').length})` };
  const opsDiagnosticsTab = { id: 'operations-diagnostics' as const, label: `Operations health (${opsDiagnostics?.overallStatus ?? '—'})` };
  const tabs = isAdmin ? [
    { id: 'users' as const, label: `Users (${members.length})` },
    categoryTab,
    opsDiagnosticsTab,
    { id: 'transactions' as const, label: `Ledger (${transactions.length})` },
    { id: 'reward-operations' as const, label: `Reward overview (${rewardAttention.length} attention)` },
    { id: 'reward-reconciliation' as const, label: `Financial reconciliation (${rewardReconciliation?.issueCount ?? '—'})` },
    { id: 'campaign-oversight' as const, label: `Campaign oversight (${campaignOversight?.flaggedCount ?? '—'})` },
    { id: 'disputes' as const, label: `Disputes & appeals (${disputes.filter((item) => item.status === 'OPEN').length} open)` },
    { id: 'obligations' as const, label: `Payout monitoring (${obligations.length})` },
    { id: 'reward-payouts' as const, label: `Reward payouts (${rewardPayouts.length})` },
    { id: 'reward-refunds' as const, label: `Reward refunds (${rewardRefunds.length})` },
    { id: 'audit' as const, label: `Audit history (${audit.length})` },
    { id: 'progression' as const, label: 'Progression' },
    { id: 'homepage' as const, label: 'Homepage feature' },
    { id: 'master-questions' as const, label: 'Master question pool' },
    { id: 'question-taxonomy' as const, label: 'Question taxonomy' },
    { id: 'learn-studio' as const, label: 'Learn Studio' },
    { id: 'content-trash' as const, label: 'Recently deleted' },
  ] : isReviewer ? [{ id: 'master-questions' as const, label: 'Master question review' }] : [categoryTab, opsDiagnosticsTab];

  return (
    <main className="quizare-workspace mx-auto w-full max-w-[1100px] px-4 py-7 sm:px-6 sm:py-9 space-y-7">
      <header className="flex flex-col gap-4 border-b border-neutral-200 pb-6 dark:border-neutral-800 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400"><Shield className="h-3.5 w-3.5" /> Platform integrity & governance</div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">{isAdmin ? "Platform administration" : isReviewer ? "Independent question review" : "Content moderation"}</h1>
          <p className="mt-1 text-xs text-neutral-500">{isAdmin ? "Manage access, content decisions, platform records and oversight through the trusted administration service." : isReviewer ? "Independently assess question quality and accuracy. Protected answer keys and administrative controls remain restricted." : "Review proposed knowledge categories. Privileged account and platform records remain restricted."}</p>
        </div>

      </header>

      <section aria-label="Governance workload overview" className="quizare-governance-overview">
        <div className="quizare-governance-intro">
          <p className="type-eyebrow">Governance overview</p>
          <p className="text-xs ui-text-muted">Current loaded queues and operational exceptions</p>
        </div>
        <div className="quizare-governance-metrics">
          <div><span className="type-meta">Pending categories</span><strong>{proposals.filter((item) => item.status === 'PENDING').length}</strong></div>
          {isAdmin && <>
            <div><span className="type-meta">Open disputes</span><strong>{disputes.filter((item) => item.status === 'OPEN').length}</strong></div>
            <div><span className="type-meta">Financial attention</span><strong>{rewardAttention.length}</strong></div>
            <div><span className="type-meta">Obligations</span><strong>{obligations.length}</strong></div>
          </>}
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
      <nav aria-label="Admin workspace sections" className="quizare-workspace-tabs flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-sm">
         {tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`min-h-10 shrink-0 whitespace-nowrap rounded-md px-3 py-2.5 text-center text-[11px] font-medium sm:text-xs ${tab === item.id ? "bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]" : "text-neutral-600 hover:bg-[var(--color-surface-soft)] dark:text-neutral-400"}`}>{item.label}</button>)}
       </nav>

      {isAdmin && <section className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><span className="text-neutral-500">Question timer</span><p className="mt-1 font-semibold">{BRAND_CONFIG.platformRules.minQuestionTimerSeconds}–{BRAND_CONFIG.platformRules.maxQuestionTimerSeconds}s</p></div>
        <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><span className="text-neutral-500">Registration cutoff</span><p className="mt-1 font-semibold">{BRAND_CONFIG.platformRules.registrationCutoffHoursBeforeStart}h</p></div>
        <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><span className="text-neutral-500">Platform fee</span><p className="mt-1 font-semibold">{(BRAND_CONFIG.platformRules.defaultPlatformFeeBps / 100).toFixed(2)}%</p></div>
        <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><span className="text-neutral-500">Payment mode</span><p className="mt-1 font-semibold text-amber-700 dark:text-amber-400">Sandbox</p></div>
      </section>}

      {tab === 'homepage' && isAdmin && (() => {
        const eligibleQuizzes = quizzes.filter((quiz) => quiz.visibility === 'PUBLIC' && ['REGISTRATION_OPEN', 'LIVE'].includes(quiz.status) && quiz.reviewerApproved);
        const selectedQuiz = eligibleQuizzes.find((quiz) => quiz.id === featuredQuizId);
        const saveFeaturedQuiz = async () => {
          const reason = window.prompt("Explain why the homepage featured challenge should change (minimum 8 characters):") ?? "";
          if (reason.trim().length < 8) return;
          if (!window.confirm("Confirm the homepage featured challenge change?")) return;
          setFeaturedQuizBusy(true); setFeaturedQuizMessage(''); setError('');
          try {
            const result = await setHomepageFeaturedQuiz(featuredQuizId || null, reason.trim());
            setFeaturedQuizMessage(result.message);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Unable to update the homepage featured quiz.');
          } finally { setFeaturedQuizBusy(false); }
        };
        return <section className="max-w-2xl space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <div><h2 className="text-base font-semibold text-neutral-950 dark:text-white">Featured knowledge challenge</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Choose the public, independently reviewed challenge highlighted on the homepage. Saving a new choice replaces the current feature.</p></div>
          <label className="block space-y-2 text-xs font-medium"><span className="text-neutral-600 dark:text-neutral-300">Featured challenge</span>
            <select value={featuredQuizId} onChange={(event) => setFeaturedQuizId(event.target.value)} className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-3 text-xs dark:border-neutral-700">
              <option value="">Automatic selection (no manual feature)</option>
              {eligibleQuizzes.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.title} · {quiz.status.replaceAll('_', ' ')}</option>)}
            </select>
          </label>
          {selectedQuiz && <div className="rounded-lg bg-neutral-50 p-3 text-xs dark:bg-neutral-900"><p className="font-semibold text-neutral-900 dark:text-white">{selectedQuiz.title}</p><p className="mt-1 text-neutral-500">{selectedQuiz.categoryName} · {selectedQuiz.questionCount} questions · {selectedQuiz.status.replaceAll('_', ' ')}</p></div>}
          {featuredQuizMessage && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{featuredQuizMessage}</p>}
          <div className="flex justify-end"><button type="button" disabled={featuredQuizBusy} onClick={() => void saveFeaturedQuiz()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{featuredQuizBusy ? 'Saving…' : 'Save homepage feature'}</button></div>
          {!eligibleQuizzes.length && <p className="text-xs text-neutral-500">No eligible public challenges are available to feature yet.</p>}
        </section>;
      })()}

      {tab === 'master-questions' && <MasterQuestionAdminPanel isAdmin={isAdmin} isReviewer={isReviewer} />}
      {tab === 'question-taxonomy' && isAdmin && <QuestionTaxonomyManager />}
      {tab === 'learn-studio' && isAdmin && <LearnStudioPanel />}
      {tab === 'content-trash' && isAdmin && <AdminContentTrashPanel />}

      {tab === 'users' && <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
        <div className="flex items-center gap-2 border-b border-neutral-200 px-5 py-4 text-sm font-semibold dark:border-neutral-800"><Users className="h-4 w-4" /> Member access and role assignments</div>
        <div className="flex flex-col gap-2 border-b border-neutral-100 p-4 dark:border-neutral-800 sm:flex-row">
          <input value={memberSearch} disabled={busy} onChange={(event) => { setMemberSearch(event.target.value); setMemberNextCursor(null); }} onKeyDown={(event) => { if (event.key === 'Enter') void searchMembers(); }} placeholder="Search name, handle, email or member ID" className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" />
          <button type="button" disabled={busy} onClick={() => void searchMembers()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Search members</button>
        </div>
        {members.map((member) => <article key={member.uid} className="flex flex-col gap-3 border-b border-neutral-100 p-4 text-xs last:border-0 dark:border-neutral-800 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0"><p className="font-semibold text-neutral-950 dark:text-white">{member.displayName} <span className="font-normal text-neutral-500">@{member.handle}</span></p><p className="break-all text-neutral-500">{member.email || member.uid}</p><p className="mt-1 text-neutral-400">{member.emailVerified ? 'Email verified' : 'Email unverified'} · {member.disabled || member.suspended ? 'Suspended' : 'Active'}</p></div>
          <div className="flex flex-wrap items-center gap-1.5"><span className="rounded border border-neutral-200 px-2 py-1 text-[11px] text-neutral-500 dark:border-neutral-700">PARTICIPANT</span>{MANAGED_ROLES.map((role) => <button key={role} type="button" onClick={() => void changeRole(member, role)} className={`rounded border px-2 py-1 text-[11px] font-medium ${member.roles.includes(role) ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300' : 'border-neutral-200 text-neutral-500 dark:border-neutral-700'}`}>{role}</button>)}<button type="button" onClick={() => void changeSuspension(member)} className={`rounded border px-2.5 py-1 text-[11px] font-medium ${member.suspended ? 'border-emerald-300 text-emerald-700' : 'border-red-300 text-red-700 dark:border-red-900 dark:text-red-400'}`}>{member.suspended ? 'Reinstate' : 'Suspend'}</button></div>
        </article>)}
        {!members.length && <p className="p-5 text-xs text-neutral-500">No member records matched this search.</p>}
        {memberNextCursor && <div className="flex justify-end border-t border-neutral-100 p-3 dark:border-neutral-800"><button type="button" disabled={busy} onClick={() => void loadMoreMembers()} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Loading…' : 'Load more members'}</button></div>}
      </section>}

      {tab === 'categories' && <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
        <div className="grid gap-2 border-b border-neutral-100 p-4 sm:grid-cols-[1fr_180px_auto] dark:border-neutral-800">
          <input value={categorySearch} disabled={busy} onChange={(event) => { setCategorySearch(event.target.value); setProposalNextCursor(null); }} onKeyDown={(event) => { if (event.key === 'Enter') void searchCategoryProposals(); }} placeholder="Search category name, description or proposer" className="min-w-0 rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" />
          <select value={categoryStatus} disabled={busy} onChange={(event) => { setCategoryStatus(event.target.value); setProposalNextCursor(null); }} className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700"><option value="">All decisions</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select>
          <button type="button" disabled={busy} onClick={() => void searchCategoryProposals()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Search queue</button>
        </div>
        {proposals.map((proposal) => <article key={proposal.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 p-4 text-xs last:border-0 dark:border-neutral-800"><div><p className="font-semibold text-neutral-950 dark:text-white">{proposal.name} <span className="font-normal text-neutral-500">· {proposal.status}</span></p><p className="mt-1 text-neutral-500">{proposal.description}</p><p className="mt-1 text-neutral-400">Proposed by {proposal.proposedByName || 'QUIZARE member'}</p></div>{proposal.status === 'PENDING' && <div className="flex gap-2"><button type="button" onClick={() => void decideProposal(proposal, 'APPROVED')} className="rounded bg-emerald-600 px-3 py-1.5 font-medium text-white">Approve</button><button type="button" onClick={() => void decideProposal(proposal, 'REJECTED')} className="rounded border border-red-300 px-3 py-1.5 font-medium text-red-700">Reject</button></div>}</article>)}
        {!proposals.length && <p className="p-5 text-xs text-neutral-500">No category proposals matched this search.</p>}
        {proposalNextCursor && <div className="flex justify-end border-t border-neutral-100 p-3 dark:border-neutral-800"><button type="button" disabled={busy} onClick={() => void loadMoreCategoryProposals()} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Loading…' : 'Load more proposals'}</button></div>}
      </section>}

      {tab === 'reward-operations' && isAdmin && <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-sm font-semibold text-neutral-950 dark:text-white">Reward Challenge operations</h2><p className="mt-1 text-xs text-neutral-500">A consolidated view of the loaded payout and refund queues. This is an operational triage surface, not a live payment settlement authority.</p></div>
          <button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Refreshing…' : 'Refresh operations'}</button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Confirmed winner queue</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rewardPayouts.length}</p></div>
          <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Ready for payout</p><p className="mt-1 text-2xl font-semibold tabular-nums">{payoutReady.length}</p></div>
          <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Ready for refund</p><p className="mt-1 text-2xl font-semibold tabular-nums">{refundReady.length}</p></div>
          <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Needs attention</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rewardAttention.length}</p></div>
        </div>
        <div className="rounded-xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5">
          <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">Operational guardrails</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-neutral-600 dark:text-neutral-300">
            <li>Provider acceptance is not proof of payout or refund settlement.</li>
            <li>Uncertain outcomes must be reconciled against the original provider operation; do not submit a duplicate.</li>
            <li>Live-money movement remains disabled. This dashboard does not change rollout or payment-provider gates.</li>
            <li>Counts reflect the current trusted queue responses; they are not lifetime financial totals or proof of deployed alerting.</li>
          </ul>
        </div>
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-800"><h3 className="text-sm font-semibold text-neutral-950 dark:text-white">Financial exceptions requiring attention</h3><p className="mt-0.5 text-[11px] text-neutral-500">Pending, processing, failed or uncertain payout/refund records.</p></div>
          {rewardAttention.map((item) => <article key={item.type + ':' + item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 p-4 text-xs last:border-0 dark:border-neutral-800">
            <div className="min-w-0"><p className="font-semibold text-neutral-950 dark:text-white">{item.title}</p><p className="mt-1 text-neutral-500">{item.type} · {item.status.replaceAll('_', ' ')} · {item.id}</p></div>
            <div className="text-right"><p className="font-semibold tabular-nums">{formatMinorCurrency(item.amount, item.currency)}</p><p className="text-[10px] text-neutral-500">Requires operator review</p></div>
          </article>)}
          {!rewardAttention.length && <p className="p-5 text-xs text-neutral-500">No payout or refund exceptions are present in the loaded queues.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('reward-payouts')} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Open payout queue</button>
          <button type="button" onClick={() => setTab('reward-refunds')} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Open refund & expiry queue</button>
        </div>
      </section>}


      {tab === 'reward-reconciliation' && isAdmin && <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-sm font-semibold text-neutral-950 dark:text-white">Reward financial reconciliation</h2><p className="mt-1 text-xs text-neutral-500">Server-side comparison of each Reward Challenge against its funding, claim, refund and payout records. This report is read-only and never repairs or changes money records.</p></div>
          <button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Checking…' : 'Run reconciliation'}</button>
        </div>
        {rewardReconciliation && <>
          <div className="grid grid-cols-3 gap-3">
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Challenges scanned</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rewardReconciliation.scanned}</p></div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">With exceptions</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rewardReconciliation.issueCount}</p></div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">No detected mismatch</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rewardReconciliation.cleanCount}</p></div>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4 text-xs dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
            <p className="font-semibold text-neutral-900 dark:text-white">Expected reward obligations by currency · current page</p>
            {Object.entries(rewardReconciliation.totalsByCurrency).map(([currency, total]) => <p key={currency} className="mt-2 text-neutral-600 dark:text-neutral-300">{currency}: {formatMinorCurrency(total.expectedAmountMinor, currency)} across {total.challengeCount} challenges</p>)}
            <p className="mt-2 text-[11px] text-neutral-500">Page scope: up to 100 challenges. {rewardReconciliation.nextCursor ? 'More records exist; this is not a lifetime total.' : 'All records in the current query were scanned.'}</p>
          </div>
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
            <div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-800"><h3 className="text-sm font-semibold text-neutral-950 dark:text-white">Ledger comparison</h3><p className="mt-0.5 text-[11px] text-neutral-500">Only records with detected inconsistencies are expanded below.</p></div>
            {rewardReconciliation.rows.filter((row) => row.issues.length > 0).map((row) => <article key={row.quizId} className="space-y-2 border-b border-neutral-100 p-4 text-xs last:border-0 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-neutral-950 dark:text-white">{row.title}</p><p className="mt-1 text-[11px] text-neutral-500">{row.quizId} · {row.challengeStatus} · {row.rewardStatus}</p></div><p className="font-semibold tabular-nums">{row.expectedAmountMinor === null ? 'Invalid amount' : formatMinorCurrency(row.expectedAmountMinor, row.currency)}</p></div>
              <div className="grid gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-neutral-50 p-2.5 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Funding</p><p className="mt-1 font-semibold">{row.funding?.status ?? 'Missing'}</p></div>
                <div className="rounded-lg bg-neutral-50 p-2.5 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Claim</p><p className="mt-1 font-semibold">{row.claim?.status ?? 'Missing'}</p></div>
                <div className="rounded-lg bg-neutral-50 p-2.5 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Refund</p><p className="mt-1 font-semibold">{row.refund?.status ?? 'None'}</p></div>
                <div className="rounded-lg bg-neutral-50 p-2.5 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Payout</p><p className="mt-1 font-semibold">{row.payout?.status ?? 'None'}</p></div>
              </div>
              <div className="flex flex-wrap gap-1.5">{row.issues.map((issue) => <span key={issue} className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">{issue.replaceAll('_', ' ')}</span>)}</div>
            </article>)}
            {!rewardReconciliation.issueCount && <p className="p-5 text-xs text-neutral-500">No cross-ledger inconsistencies were detected in the scanned page.</p>}
          </div>
        </>}
      </section>}


      {tab === 'campaign-oversight' && isAdmin && <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-sm font-semibold text-neutral-950 dark:text-white">Campaign oversight & integrity signals</h2><p className="mt-1 text-xs text-neutral-500">Explainable governance and reward-state checks to help administrators decide what needs human review. A signal is not a finding of misconduct.</p></div>
          <button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Scanning…' : 'Refresh oversight'}</button>
        </div>
        {campaignOversight && <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Campaigns scanned</p><p className="mt-1 text-2xl font-semibold tabular-nums">{campaignOversight.scanned}</p></div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Flagged for review</p><p className="mt-1 text-2xl font-semibold tabular-nums">{campaignOversight.flaggedCount}</p></div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">High severity</p><p className="mt-1 text-2xl font-semibold tabular-nums">{campaignOversight.highSeverityCount}</p></div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">No signal detected</p><p className="mt-1 text-2xl font-semibold tabular-nums">{campaignOversight.cleanCount}</p></div>
          </div>
          <div className="rounded-xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5">
            <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">How to interpret these signals</p>
            <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">Signals identify observable data inconsistencies such as missing approvals, overlapping governance assignments or reward funding mismatches. They do not prove fraud or intent. Review the underlying records before taking action. This scan is read-only and covers only the displayed page.</p>
          </div>
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
            <div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-800"><h3 className="text-sm font-semibold text-neutral-950 dark:text-white">Campaigns requiring attention</h3><p className="mt-0.5 text-[11px] text-neutral-500">Only campaigns with one or more review signals are shown.</p></div>
            {campaignOversight.rows.filter((row) => row.signalCount > 0).map((row) => <article key={row.quizId} className="space-y-3 border-b border-neutral-100 p-4 last:border-0 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-sm font-semibold text-neutral-950 dark:text-white">{row.title}</p><p className="mt-1 text-[11px] text-neutral-500">{row.challengeType} · {row.status.replaceAll('_', ' ')} · {row.visibility || 'Visibility unknown'} · {row.quizId}</p><p className="mt-1 text-[11px] text-neutral-500">Creator: {row.creatorName} · {row.registeredCount} registered · {row.questionCount} questions</p></div>
                <span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${row.severity === 'HIGH' ? 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300'}`}>{row.severity} · {row.signalCount} signals</span>
              </div>
              {row.challengeType === 'REWARD' && <p className="text-[11px] text-neutral-500">Reward: {row.rewardAmountMinor === null ? 'Invalid amount' : formatMinorCurrency(row.rewardAmountMinor, row.currency)} · Funding: {row.fundingStatus.replaceAll('_', ' ')}</p>}
              <div className="space-y-2">{row.signals.map((signal) => <div key={signal.code} className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800"><p className="text-[11px] font-semibold text-neutral-900 dark:text-neutral-100">{signal.code.replaceAll('_', ' ')}</p><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{signal.explanation}</p></div>)}</div>
            </article>)}
            {!campaignOversight.flaggedCount && <p className="p-5 text-xs text-neutral-500">No review signals were detected in the scanned page. This is not a guarantee that every campaign is risk-free.</p>}
          </div>
          <p className="text-[11px] text-neutral-500">Page scope: {campaignOversight.scanned} campaigns. {campaignOversight.nextCursor ? 'Additional campaign records remain beyond this page.' : 'The current query has no further page.'} Medium severity signals: {campaignOversight.mediumSeverityCount}.</p>
          {campaignOversight.nextCursor && <div className="flex justify-end"><button type="button" onClick={() => void loadNextCampaignOversightPage()} disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Loading…' : 'Load next campaign page'}</button></div>}
        </>}
      </section>}

      {tab === 'reward-payouts' && isAdmin && <section className="space-y-4">
        <div className="rounded-xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5">
          <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">Sandbox payout controls</p>
          <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">Only confirmed Reward Challenge winners with verified full funding and a TransactPay-verified beneficiary are eligible. Provider acceptance is not proof of credit. Live money movement remains disabled.</p>
        </div>
        {payoutMessage && <p role="status" className="rounded-lg bg-neutral-100 px-4 py-3 text-xs text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">{payoutMessage}</p>}
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800"><div><h2 className="text-sm font-semibold text-neutral-950 dark:text-white">Confirmed reward obligations</h2><p className="mt-0.5 text-[11px] text-neutral-500">Showing up to 100 Reward Challenges with a confirmed winner.</p></div><button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-neutral-200 px-3 py-2 text-[11px] font-semibold dark:border-neutral-700">{busy ? 'Refreshing…' : 'Refresh'}</button></div>
          {rewardPayouts.map((item) => {
            const status = item.payout?.status ?? (item.beneficiary?.verified ? 'AWAITING_ADMIN_RELEASE' : 'AWAITING_BENEFICIARY');
            const canRelease = !item.payout && item.beneficiary?.verified && item.fundingStatus === 'VERIFIED' && item.rewardStatus === 'AWARDED';
            const canRequery = Boolean(item.payout && ['PENDING', 'PROCESSING', 'RECONCILIATION_REQUIRED'].includes(item.payout.status));
            return <article key={item.quizId} className="space-y-3 border-b border-neutral-100 p-4 last:border-0 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-sm font-semibold text-neutral-950 dark:text-white">{item.title}</p><p className="mt-1 text-xs text-neutral-500">{item.winnerName} · {item.winnerUserId}</p><p className="mt-1 text-[11px] text-neutral-400">Challenge {item.quizId}</p></div>
                <div className="text-right"><p className="font-display text-base font-semibold tabular-nums text-neutral-950 dark:text-white">{formatMinorCurrency(item.amountMinor, item.currency)}</p><span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">{status.replaceAll('_', ' ')}</span></div>
              </div>
              <div className="grid gap-2 text-xs sm:grid-cols-3">
                <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] uppercase tracking-wide text-neutral-500">Funding</p><p className="mt-1 font-semibold text-neutral-800 dark:text-neutral-200">{item.fundingStatus.replaceAll('_', ' ')}</p></div>
                <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] uppercase tracking-wide text-neutral-500">Beneficiary</p><p className="mt-1 font-semibold text-neutral-800 dark:text-neutral-200">{item.beneficiary?.verified ? `${item.beneficiary.accountName} · •••• ${item.beneficiary.accountNumberLast4}` : 'Not verified yet'}</p></div>
                <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] uppercase tracking-wide text-neutral-500">Challenge</p><p className="mt-1 font-semibold text-neutral-800 dark:text-neutral-200">{item.rewardStatus.replaceAll('_', ' ')}</p></div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {canRelease && <button type="button" disabled={payoutBusyQuizId === item.quizId} onClick={() => void releaseRewardPayout(item)} className="rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{payoutBusyQuizId === item.quizId ? 'Working…' : 'Release full reward'}</button>}
                {canRequery && <button type="button" disabled={payoutBusyQuizId === item.quizId} onClick={() => void requeryRewardPayout(item)} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200">{payoutBusyQuizId === item.quizId ? 'Checking…' : 'Reconcile status'}</button>}
                {item.payout?.status === 'PAID' && <span className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">Provider confirms paid</span>}
                {item.payout?.status === 'FAILED' && <span className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:bg-red-950/30 dark:text-red-300">Failed · manual review required</span>}
              </div>
            </article>;
          })}
          {!rewardPayouts.length && <p className="p-5 text-xs text-neutral-500">No confirmed Reward Challenge winners are awaiting payout at this time.</p>}
        </div>
      </section>}

      {tab === 'reward-refunds' && isAdmin && <section className="space-y-4">
        <div className="rounded-xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5">
          <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">Refund controls · sandbox only</p>
          <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">Expired challenges are refundable only after every accepted submission has finished scoring and no winner claim exists. A TransactPay refund acknowledgement is not proof of settlement. Final confirmation requires provider evidence and a second administrator.</p>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={refundBusyQuizId === 'expiry-sweep'} onClick={() => void sweepRewardExpiry()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{refundBusyQuizId === 'expiry-sweep' ? 'Scanning…' : 'Run expiry sweep'}</button><button type="button" disabled={busy} onClick={() => void refresh()} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Refresh queue</button></div>
        </div>
        {refundMessage && <p role="status" className="rounded-lg bg-neutral-100 px-4 py-3 text-xs text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">{refundMessage}</p>}
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-800"><h2 className="text-sm font-semibold text-neutral-950 dark:text-white">Expired reward obligations</h2><p className="mt-0.5 text-[11px] text-neutral-500">Eligible no-winner refunds and all existing refund intents (up to 100 challenges).</p></div>
          {rewardRefunds.map((item) => {
            const status = item.refund?.status ?? (item.eligible ? 'READY_FOR_REFUND' : item.fundingStatus);
            const canRelease = item.eligible && !item.refund;
            const awaitingIndependentReview = Boolean(item.refund && ['PENDING', 'REFUND_PENDING', 'RECONCILIATION_REQUIRED'].includes(item.refund.status));
            const canConfirm = awaitingIndependentReview && item.refund?.requestedBy !== currentUserId;
            return <article key={item.quizId} className="space-y-3 border-b border-neutral-100 p-4 last:border-0 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold text-neutral-950 dark:text-white">{item.title}</p><p className="mt-1 text-[11px] text-neutral-400">Challenge {item.quizId}</p></div><div className="text-right"><p className="font-display text-base font-semibold tabular-nums text-neutral-950 dark:text-white">{formatMinorCurrency(item.amountMinor, item.currency)}</p><span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">{status.replaceAll('_', ' ')}</span></div></div>
              <div className="grid gap-2 text-xs sm:grid-cols-3"><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] uppercase tracking-wide text-neutral-500">Challenge</p><p className="mt-1 font-semibold">{item.rewardStatus.replaceAll('_', ' ')}</p></div><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] uppercase tracking-wide text-neutral-500">Funding</p><p className="mt-1 font-semibold">{item.fundingStatus.replaceAll('_', ' ')}</p></div><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] uppercase tracking-wide text-neutral-500">Refund reference</p><p className="mt-1 font-mono text-[11px]">{item.refund ? (item.refund.refundReference ?? 'Awaiting provider reference') : 'Not requested'}</p></div></div>
              {item.refund && <div className="rounded-lg bg-neutral-50 p-3 text-[11px] text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300"><p>Requested by: {item.refund.requestedBy}</p>{item.refund.confirmedBy && <p className="mt-1">Confirmed by: {item.refund.confirmedBy}</p>}{item.refund.reconciliationEvidenceReference && <p className="mt-1">Evidence: {item.refund.reconciliationEvidenceReference}</p>}{item.refund.reconciliationNote && <p className="mt-1">{item.refund.reconciliationNote}</p>}</div>}
              <div className="flex flex-wrap justify-end gap-2">
                {canRelease && <button type="button" disabled={refundBusyQuizId === item.quizId} onClick={() => void releaseRewardRefund(item)} className="rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{refundBusyQuizId === item.quizId ? 'Working…' : 'Request full refund'}</button>}
                {awaitingIndependentReview && !canConfirm && <span className="rounded-lg bg-neutral-100 px-3 py-2 text-xs text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">Awaiting a different administrator</span>}
                {canConfirm && <button type="button" disabled={refundBusyQuizId === item.quizId} onClick={() => void confirmRewardRefund(item)} className="rounded-lg border border-amber-500 px-3 py-2 text-xs font-semibold text-amber-800 disabled:opacity-50 dark:text-amber-300">{refundBusyQuizId === item.quizId ? 'Confirming…' : 'Verify provider refund'}</button>}
                {item.refund?.status === 'REFUNDED' && <span className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">Refund independently confirmed</span>}
              </div>
            </article>;
          })}
          {!rewardRefunds.length && <p className="p-5 text-xs text-neutral-500">No expired Reward Challenges currently require refund action.</p>}
        </div>
      </section>}
      {tab === 'transactions' && <section className="space-y-3">
        <div className="grid gap-2 rounded-xl border border-neutral-200 bg-white p-4 sm:grid-cols-2 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <input value={transactionSearch} disabled={busy} onChange={(event) => { setTransactionSearch(event.target.value); setTransactionNextCursor(null); }} placeholder="Search reference, member ID or challenge ID" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" />
          <div className="flex gap-2"><input value={transactionStatus} disabled={busy} onChange={(event) => { setTransactionStatus(event.target.value); setTransactionNextCursor(null); }} placeholder="Exact status" className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><input value={transactionProvider} disabled={busy} onChange={(event) => { setTransactionProvider(event.target.value); setTransactionNextCursor(null); }} placeholder="Provider" className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /></div>
          <div className="sm:col-span-2 flex justify-end"><button type="button" disabled={busy} onClick={() => void searchTransactions()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Search transactions</button></div>
        </div>
        <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white text-xs dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">{transactions.map((item) => <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-mono font-semibold">{item.reference}</p><p className="text-neutral-500">{item.provider} · {item.status} · {item.quizId || 'Unassigned challenge'}</p></div><div className="text-right"><p className="font-semibold">{formatMinorCurrency(item.amountMinor, item.currency)}</p><p className="text-neutral-500">User {item.userId || 'Unknown'}</p></div></article>)}{!transactions.length && <p className="p-5 text-neutral-500">No trusted transaction records matched this search. Payment settlement remains disabled.</p>}</div>
        {transactionNextCursor && <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void loadMoreTransactions()} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Loading…' : 'Load more transactions'}</button></div>}
      </section>}

      {tab === 'progression' && isAdmin && <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <div><p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Progression processing</p><p className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">{progressionEnabled ? 'Enabled' : 'Disabled'}</p><p className="mt-1 text-xs text-neutral-500">Participation awards are created only from finalized, verified challenge results. Existing records are preserved when awards are disabled.</p></div>
          {progressionEnabled ? <button type="button" onClick={() => void turnOffProgression()} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:text-red-300">Disable awards</button> : progressionActiveRulesetId ? <button type="button" onClick={() => void turnOnProgression()} className="rounded-lg border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:text-emerald-300">Enable awards</button> : null}
        </div>
        {progressionMessage && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">{progressionMessage}</p>}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <h2 className="text-base font-semibold text-neutral-950 dark:text-white">Create a draft ruleset</h2>
          <p className="mt-1 text-xs leading-5 text-neutral-500">Define event awards, levels and milestones as JSON. A draft does not award points. Activation requires an explicit confirmation and complete rules.</p>
          <textarea value={rulesetJson} onChange={(event) => setRulesetJson(event.target.value)} rows={13} spellCheck={false} placeholder={'{\n  "name": "Approved progression rules",\n  "version": "v1",\n  "pointsByEvent": { "QUIZ_COMPLETED": 0, "QUIZ_WON": 0 },\n  "caps": { "perQuizPoints": 0, "dailyPoints": 0 },\n  "levels": [{ "level": 1, "title": "Starter", "pointsRequired": 0 }],\n  "milestones": []\n}'} className="mt-3 w-full rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs leading-5 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100" />
          <div className="mt-3 flex justify-end"><button type="button" disabled={!rulesetJson.trim()} onClick={() => void saveRuleset()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Save draft ruleset</button></div>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <div className="border-b border-neutral-200 px-5 py-4 text-sm font-semibold dark:border-neutral-800">Ruleset history</div>
          {rulesets.map((ruleset) => <article key={ruleset.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 p-4 text-xs last:border-0 dark:border-neutral-800"><div><p className="font-semibold text-neutral-950 dark:text-white">{ruleset.name} <span className="font-normal text-neutral-500">· {ruleset.version}</span></p><p className="mt-1 text-neutral-500">Status: {ruleset.status}</p></div>{ruleset.status === 'DRAFT' && <button type="button" onClick={() => void activateRuleset(ruleset)} className="rounded-lg border border-[var(--quizare-brand-ink)]/20 px-3 py-2 text-xs font-semibold text-[var(--quizare-brand-ink)] dark:border-[var(--quizare-accent-ink)]/30 dark:text-[var(--quizare-accent-ink)]">Review & activate</button>}</article>)}
          {!rulesets.length && <p className="p-5 text-xs text-neutral-500">No progression rulesets have been created.</p>}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <h2 className="text-base font-semibold text-neutral-950 dark:text-white">Participant recognition record</h2>
          <p className="mt-1 text-xs text-neutral-500">Inspect the trusted balance and append a reasoned correction. Adjustments cannot reduce a balance below zero.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={progressionAccountUid} onChange={(event) => setProgressionAccountUid(event.target.value)} placeholder="Participant UID" className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" /><button type="button" disabled={!progressionAccountUid.trim()} onClick={() => void inspectProgressionAccount()} className="rounded-lg border border-neutral-300 px-4 py-2.5 text-xs font-semibold dark:border-neutral-700">Inspect record</button></div>
          {progressionAccount && <div className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-xs"><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-neutral-500">Points</p><p className="mt-1 font-semibold">{progressionAccount.account.totalPoints.toLocaleString()}</p></div><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-neutral-500">Completed</p><p className="mt-1 font-semibold">{progressionAccount.account.quizzesCompleted}</p></div><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-neutral-500">Wins</p><p className="mt-1 font-semibold">{progressionAccount.account.quizzesWon}</p></div></div>
            <div className="space-y-1">{progressionAccount.ledger.slice(0,8).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 py-2 text-xs dark:border-neutral-800"><span className="text-neutral-600 dark:text-neutral-300">{item.event.replaceAll('_',' ')}{item.reason ? ` · ${item.reason}` : ''}</span><span className="flex items-center gap-3"><strong>{item.pointsDelta > 0 ? '+' : ''}{item.pointsDelta}</strong>{item.pointsDelta > 0 && ['QUIZ_COMPLETED', 'QUIZ_WON'].includes(item.event) && <button type="button" onClick={() => void reverseAward(item.id)} className="rounded-md border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-700 dark:border-red-900 dark:text-red-300">Reverse award</button>}</span></div>)}</div>
            {progressionAccount.ledger.some((item) => item.pointsDelta > 0 && ['QUIZ_COMPLETED', 'QUIZ_WON'].includes(item.event)) && <div className="space-y-2 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">Reason required for award reversal<input value={reversalReason} onChange={(event) => { setReversalReason(event.target.value); setReversalRequestKey(''); }} maxLength={500} placeholder="Explain why this points award must be reversed (min 8 characters)" className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" /></label><p className="text-[11px] leading-4 text-neutral-500">Reversals append a negative ledger entry. They change points only; they do not alter official quiz results, completion counts or milestone history.</p></div>}
            <div className="grid gap-2 sm:grid-cols-[0.5fr_1fr_auto]"><input value={adjustmentPoints} onChange={(event) => { setAdjustmentPoints(event.target.value); setAdjustmentRequestKey(""); }} type="number" step="1" placeholder="+/- points" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" /><input value={adjustmentReason} onChange={(event) => { setAdjustmentReason(event.target.value); setAdjustmentRequestKey(""); }} placeholder="Reason for adjustment (min 8 characters)" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" /><button type="button" onClick={() => void submitPointsAdjustment()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Record adjustment</button></div>
          </div>}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          <h2 className="text-base font-semibold text-neutral-950 dark:text-white">Process finalized challenge results</h2>
          <p className="mt-1 text-xs text-neutral-500">Safe to retry: each participant and challenge is processed once per source event. Only verified result records are eligible.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={processQuizId} onChange={(event) => setProcessQuizId(event.target.value)} placeholder="Finalized challenge ID" className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" /><button type="button" disabled={!processQuizId.trim()} onClick={() => void processQuiz()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Process progression</button></div>
        </div>
      </section>}

      {tab === 'disputes' && <section className="space-y-4">
        <div className="rounded-xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5"><p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">Independent dispute review</p><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">Decisions are restricted to administrators who are not the submitter, campaign creator, moderator or reviewer; appeals must also be decided by someone other than the original decision-maker. Evidence is shown as opaque references; no private file contents are exposed here.</p></div>
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
          {disputes.map((item) => <article key={item.id} className="space-y-3 border-b border-neutral-100 p-4 last:border-0 dark:border-neutral-800">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold text-neutral-950 dark:text-white">{item.quizTitle} · {item.type.replaceAll('_', ' ')}</p><p className="mt-1 text-[11px] text-neutral-500">{item.quizId} · {item.status} · Submitted {item.createdAtMs ? new Date(item.createdAtMs).toLocaleString() : 'date unavailable'}</p><p className="mt-1 text-[11px] text-neutral-500">Participant {item.submittedBy}{item.attemptId ? ' · Attempt ' + item.attemptId : ''}{item.appealOf ? ' · Appeal of ' + item.appealOf : ''}</p></div><span className="rounded-md bg-neutral-100 px-2 py-1 text-[10px] font-semibold text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">{item.status}</span></div>
            <p className="whitespace-pre-wrap text-xs leading-5 text-neutral-700 dark:text-neutral-300">{item.reason}</p>
            {item.evidenceReferences.length > 0 && <div className="rounded-lg bg-neutral-50 p-3 text-[11px] dark:bg-neutral-900"><p className="font-semibold">Evidence references</p><p className="mt-1 break-all text-neutral-600 dark:text-neutral-300">{item.evidenceReferences.join(' · ')}</p></div>}
            {item.decision && <div className="rounded-lg bg-neutral-50 p-3 text-xs dark:bg-neutral-900"><p className="font-semibold">{item.decision.outcome} · {item.decision.reviewedBy}</p><p className="mt-1 text-neutral-600 dark:text-neutral-300">{item.decision.note}</p></div>}
            {item.status === 'OPEN' && <div className="space-y-2"><textarea value={disputeNotes[item.id] ?? ''} onChange={(event) => setDisputeNotes((previous) => ({ ...previous, [item.id]: event.target.value }))} rows={2} maxLength={1000} placeholder="Independent decision rationale (minimum 12 characters)" className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><div className="flex flex-wrap justify-end gap-2">{(['UPHELD', 'OVERTURNED', 'DISMISSED'] as const).map((outcome) => <button key={outcome} type="button" disabled={disputeBusyId === item.id || (disputeNotes[item.id] ?? '').trim().length < 12} onClick={() => void decideDispute(item, outcome)} className="rounded-lg border border-neutral-300 px-3 py-2 text-[11px] font-semibold disabled:opacity-40 dark:border-neutral-700">{disputeBusyId === item.id ? 'Saving…' : outcome.replaceAll('_', ' ')}</button>)}</div></div>}
          </article>)}
          {!disputes.length && <p className="p-5 text-xs text-neutral-500">No disputes have been submitted in the loaded page.</p>}
        </div>
        {disputeNextCursor && <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void loadNextDisputePage()} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Load next dispute page</button></div>}
      </section>}

      {tab === 'obligations' && <section className="space-y-4">
        <div className="rounded-xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5"><p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">Operational follow-up only</p><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">The 24-hour indicator is an age-based review prompt, not a contractual settlement SLA. This view never retries a provider request or marks an obligation settled. Results and counts cover the loaded challenge pages only; use the continuation control to inspect older challenges.</p></div>
        <div className="grid grid-cols-3 gap-2 text-xs"><div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-neutral-500">Reconciliation</p><p className="mt-1 text-xl font-semibold">{obligations.filter((item) => item.attention === 'RECONCILIATION_REQUIRED').length}</p></div><div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-neutral-500">Over 24 hours</p><p className="mt-1 text-xl font-semibold">{obligations.filter((item) => item.attention === 'OLDER_THAN_24_HOURS').length}</p></div><div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-neutral-500">Follow-up</p><p className="mt-1 text-xl font-semibold">{obligations.filter((item) => item.attention === 'FOLLOW_UP').length}</p></div></div>
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">{obligations.map((item) => <article key={item.kind + item.quizId} className="space-y-2 border-b border-neutral-100 p-4 text-xs last:border-0 dark:border-neutral-800"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-neutral-950 dark:text-white">{item.title} · {item.kind}</p><p className="mt-1 text-[11px] text-neutral-500">{item.quizId} · {item.status} · {item.ageHours === null ? 'Age unavailable' : item.ageHours + 'h since last update'}</p></div><p className="font-semibold">{formatMinorCurrency(item.amountMinor, item.currency)}</p></div><p className="text-neutral-600 dark:text-neutral-300">{item.guidance}</p><p className="text-[10px] text-neutral-500">Provider reference {item.providerReferencePresent ? 'recorded' : 'missing'} · {item.attention.replaceAll('_', ' ')}</p></article>)}{!obligations.length && <p className="p-5 text-xs text-neutral-500">No unresolved payout or refund obligations were found in the loaded page.</p>}</div>
        {obligationNextCursor && <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void loadNextObligationPage()} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Load next obligation page</button></div>}
      </section>}

      {tab === 'operations-diagnostics' && (isAdmin || isModerator) && <section className="space-y-4" data-testid="operations-diagnostics-panel">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">Operational diagnostics (read-only)</h2>
            <p className="mt-1 text-xs text-neutral-500">Bounded sample across Firestore reliability queues. Strictly read-only, PII-redacted, with live money disabled.</p>
          </div>
          <button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{busy ? 'Refreshing…' : 'Refresh diagnostics'}</button>
        </div>
        {opsDiagnostics ? <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              <p className="text-[11px] text-neutral-500">Overall status</p>
              <p className={`mt-1 text-sm font-semibold ${opsDiagnostics.overallStatus === 'CRITICAL' ? 'text-red-700 dark:text-red-400' : opsDiagnostics.overallStatus === 'ATTENTION' ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}`}>{opsDiagnostics.overallStatus}</p>
            </div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              <p className="text-[11px] text-neutral-500">Datastore authority</p>
              <p className="mt-1 text-sm font-semibold">{opsDiagnostics.datastoreAuthority}</p>
            </div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              <p className="text-[11px] text-neutral-500">PII & financial redaction</p>
              <p className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">Enforced</p>
            </div>
            <div className="quizare-stat-card rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              <p className="text-[11px] text-neutral-500">Sample limit</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">{opsDiagnostics.sampleLimitPerCollection} / collection</p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {Object.values(opsDiagnostics.signals).map((signal) => (
              <article key={signal.id} className="space-y-2 rounded-xl border border-neutral-200 bg-white p-4 text-xs dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-neutral-950 dark:text-white">{signal.label}</h3>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      Count: <strong className="tabular-nums text-neutral-800 dark:text-neutral-200">{signal.count}</strong>
                      {signal.oldestAgeMinutes !== null ? ` · Oldest: ${signal.oldestAgeMinutes}m` : ''}
                    </p>
                  </div>
                  <span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${signal.status === 'CRITICAL' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : signal.status === 'ATTENTION' || signal.status === 'UNAVAILABLE' ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>{signal.status}</span>
                </div>
                {signal.errorCode && <p className="font-mono text-[11px] text-amber-700 dark:text-amber-300">{signal.errorCode}</p>}
                <p className="leading-5 text-neutral-600 dark:text-neutral-300">{signal.recoveryGuidance}</p>
                {signal.sampleIds.length > 0 && <p className="break-all font-mono text-[10px] text-neutral-500">Opaque IDs: {signal.sampleIds.join(', ')}</p>}
              </article>
            ))}
          </div>
        </> : <p className="rounded-xl border border-neutral-200 bg-white p-5 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">Operational diagnostics are currently unavailable. Use Refresh diagnostics to retry.</p>}
      </section>}

      {tab === 'audit' && <section className="space-y-3">
        <div className="grid gap-2 rounded-xl border border-neutral-200 bg-white p-4 sm:grid-cols-2 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><input value={auditSearch} disabled={busy} onChange={(event) => { setAuditSearch(event.target.value); setAuditNextCursor(null); }} placeholder="Search action, summary or actor" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><input value={auditAction} disabled={busy} onChange={(event) => { setAuditAction(event.target.value); setAuditNextCursor(null); }} placeholder="Action contains…" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><input value={auditActorId} disabled={busy} onChange={(event) => { setAuditActorId(event.target.value); setAuditNextCursor(null); }} placeholder="Exact actor UID" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><input value={auditTargetId} disabled={busy} onChange={(event) => { setAuditTargetId(event.target.value); setAuditNextCursor(null); }} placeholder="Exact target ID" className="rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><div className="sm:col-span-2 flex justify-end"><button type="button" disabled={busy} onClick={() => void searchAuditHistory()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Search audit history</button></div></div>
        <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white text-xs dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">{audit.map((entry) => <article key={entry.id} className="flex flex-wrap items-center justify-between gap-2 p-4"><div><p className="font-semibold text-neutral-950 dark:text-white">{entry.action}</p><p className="mt-1 text-neutral-500">{entry.summary}</p><p className="mt-1 text-[10px] text-neutral-400">Actor {entry.actorId} · Target {entry.targetId}</p></div><p className="text-neutral-400">{entry.actorName} · {new Date(entry.createdAtMs).toLocaleString()}</p></article>)}{!audit.length && <p className="p-5 text-neutral-500">No audit entries matched this page and filter.</p>}</div>
        <p className="text-[11px] text-neutral-500">Search filters are applied to each scanned page of the append-only audit log. Load subsequent pages to continue through older history.</p>
        {auditNextCursor && <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void searchAuditHistory(auditNextCursor, true)} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Load older audit entries</button></div>}
      </section>}
    </main>
  );
};
