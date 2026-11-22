import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Shield, Users } from 'lucide-react';
import { BRAND_CONFIG, formatMinorCurrency } from '../config/brand';
import { useQuizare } from '../services/QuizareContext';
import type { UserRole } from '../types/domain';

const ALL_ROLES: UserRole[] = ['PARTICIPANT', 'CREATOR', 'REVIEWER', 'MODERATOR', 'ADMIN'];

export const AdminConsoleView: React.FC = () => {
  const {
    currentUser,
    users,
    categories,
    reports,
    transactions,
    auditLogs,
    updateUserRoles,
    toggleUserSuspension,
    moderateCategory,
    resolveReport,
    setAuthModalOpen,
  } = useQuizare();

  const [tab, setTab] = useState<'users' | 'categories' | 'reports' | 'transactions' | 'audit'>('users');

  if (!currentUser || !currentUser.roles.includes('ADMIN')) {
    return (
      <main className="mx-auto max-w-[800px] px-4 py-16 sm:px-6 text-center space-y-4">
        <Lock className="mx-auto h-8 w-8 text-neutral-400" />
        <h1 className="font-display text-xl font-semibold text-neutral-950 dark:text-white">
          Administrator Privileges Required
        </h1>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          QUIZARE enforces least-privilege access controls. Switch to an Admin account (e.g., Chinedu Eze) in the Account modal to inspect platform administration.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
        >
          Open Account Switcher
        </button>
      </main>
    );
  }

  const toggleRole = (uid: string, role: UserRole, currentRoles: UserRole[]) => {
    const has = currentRoles.includes(role);
    const next = has ? currentRoles.filter((r) => r !== role) : [...currentRoles, role];
    if (!next.includes('PARTICIPANT')) next.unshift('PARTICIPANT');
    updateUserRoles(uid, next);
  };

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-200 pb-6 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Shield className="h-3.5 w-3.5" />
            Least-Privilege Platform Governance
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">
            Administration Console
          </h1>
        </div>

        <div className="flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
          {[
            { id: 'users', label: `Users (${users.length})` },
            { id: 'categories', label: `Categories (${categories.length})` },
            { id: 'reports', label: `Reports (${reports.length})` },
            { id: 'transactions', label: `Ledger (${transactions.length})` },
            { id: 'audit', label: `Audit Logs (${auditLogs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Platform Config Strip */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs tabular-nums">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-neutral-500">Timer Bounds</span>
          <p className="mt-1 font-semibold text-neutral-950 dark:text-white">
            {BRAND_CONFIG.platformRules.minQuestionTimerSeconds}–{BRAND_CONFIG.platformRules.maxQuestionTimerSeconds}s
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-neutral-500">Registration Cutoff</span>
          <p className="mt-1 font-semibold text-neutral-950 dark:text-white">
            {BRAND_CONFIG.platformRules.registrationCutoffHoursBeforeStart}h before start
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-neutral-500">Explicit Platform Fee</span>
          <p className="mt-1 font-semibold text-neutral-950 dark:text-white">
            {(BRAND_CONFIG.platformRules.defaultPlatformFeeBps / 100).toFixed(2)}%
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-neutral-500">Active Payment Mode</span>
          <p className="mt-1 font-semibold text-amber-700 dark:text-amber-400">
            Sandbox (Spark Tier)
          </p>
        </div>
      </section>

      {tab === 'users' && (
        <section className="rounded-xl border border-neutral-200 bg-white overflow-hidden dark:border-neutral-800 dark:bg-[#111318]">
          <div className="border-b border-neutral-200 px-5 py-3.5 dark:border-neutral-800 flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
            <Users className="h-4 w-4" /> User & Privilege Management
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {users.map((u) => (
              <div key={u.uid} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-neutral-950 dark:text-white">
                    {u.displayName} <span className="font-normal text-neutral-500">(@{u.handle})</span>
                  </p>
                  <p className="text-neutral-500">{u.email}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ALL_ROLES.map((role) => {
                    const active = u.roles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleRole(u.uid, role, u.roles)}
                        className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                            : 'border-neutral-200 text-neutral-500 dark:border-neutral-800'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => toggleUserSuspension(u.uid)}
                    className={`ml-2 rounded border px-2.5 py-1 text-[11px] font-medium ${
                      u.suspended
                        ? 'border-emerald-300 text-emerald-700'
                        : 'border-red-300 text-red-700 dark:border-red-900 dark:text-red-400'
                    }`}
                  >
                    {u.suspended ? 'Reinstate' : 'Suspend'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'categories' && (
        <section className="rounded-xl border border-neutral-200 bg-white divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#111318] dark:divide-neutral-800">
          {categories.map((cat) => (
            <div key={cat.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-neutral-950 dark:text-white">
                  {cat.name} ·{' '}
                  <span className="font-normal text-neutral-500">
                    {cat.isOfficial ? 'Official' : 'Custom'} ({cat.moderationStatus})
                  </span>
                </p>
                <p className="text-neutral-500">{cat.description}</p>
              </div>
              {!cat.isOfficial && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => moderateCategory(cat.id, 'APPROVED')}
                    className="rounded bg-emerald-600 px-3 py-1.5 font-medium text-white"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => moderateCategory(cat.id, 'REJECTED')}
                    className="rounded border border-red-300 px-3 py-1.5 font-medium text-red-700"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {tab === 'reports' && (
        <section className="space-y-3">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318] flex flex-wrap items-center justify-between gap-4 text-xs"
            >
              <div className="space-y-1">
                <p className="font-semibold text-neutral-950 dark:text-white">
                  {rep.targetType.replace(/_/g, ' ')} · {rep.targetLabel}
                </p>
                <p className="text-neutral-600 dark:text-neutral-400">
                  Reported by {rep.reporterName}: {rep.reason}
                </p>
                <p className="text-neutral-500">Status: {rep.status}</p>
              </div>
              {rep.status === 'OPEN' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resolveReport(rep.id, 'RESOLVED')}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-medium text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveReport(rep.id, 'DISMISSED')}
                    className="inline-flex items-center gap-1 rounded border border-neutral-300 px-3 py-1.5 font-medium text-neutral-700 dark:border-neutral-700 dark:text-neutral-300"
                  >
                    <AlertCircle className="h-3.5 w-3.5" /> Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {tab === 'transactions' && (
        <section className="rounded-xl border border-neutral-200 bg-white divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#111318] dark:divide-neutral-800 text-xs tabular-nums">
          {transactions.map((tx) => (
            <div key={tx.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono font-semibold text-neutral-950 dark:text-white">{tx.reference}</p>
                <p className="text-neutral-500">
                  {tx.provider} · {tx.status} · Idempotency: {tx.idempotencyKey}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-neutral-950 dark:text-white">
                  {formatMinorCurrency(tx.totalChargedMinor, tx.currency)}
                </p>
                <p className="text-neutral-500">
                  Pool {formatMinorCurrency(tx.netPrizeContributionMinor, tx.currency)} · Fee {formatMinorCurrency(tx.platformFeeMinor, tx.currency)}
                </p>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === 'audit' && (
        <section className="rounded-xl border border-neutral-200 bg-white divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#111318] dark:divide-neutral-800 text-xs tabular-nums">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-neutral-950 dark:text-white">{log.action}</span>
                <span className="mx-1.5 text-neutral-400">·</span>
                <span className="text-neutral-600 dark:text-neutral-300">{log.summary}</span>
              </div>
              <span className="text-neutral-400">
                {log.actorName} · {new Date(log.createdAtMs).toLocaleString()}
              </span>
            </div>
          ))}
        </section>
      )}
    </main>
  );
};
