import React, { useState } from 'react';
import { Bell, Flag, MessageSquare, Pin, Send } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';

export const DiscussionsView: React.FC = () => {
  const {
    categories,
    discussions,
    comments,
    followedDiscussionIds,
    createDiscussionThread,
    addDiscussionComment,
    toggleFollowDiscussion,
    createReport,
  } = useQuizare();

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat-medical');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  const filteredThreads = discussions.filter(
    (d) => categoryFilter === 'ALL' || d.categoryId === categoryFilter
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    createDiscussionThread({
      scope: 'CATEGORY',
      categoryId,
      title,
      body,
    });
    setTitle('');
    setBody('');
  };

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 space-y-8">
      <div className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">
          Community Discussions
        </h1>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Academic threads by discipline, pre-quiz announcements, and post-competition reviews. Live answer keys are never permitted.
        </p>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategoryFilter('ALL')}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
            categoryFilter === 'ALL'
              ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
              : 'border-neutral-200 bg-white text-neutral-700 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-300'
          }`}
        >
          All Disciplines
        </button>
        {categories.slice(0, 8).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryFilter(c.id)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              categoryFilter === c.id
                ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                : 'border-neutral-200 bg-white text-neutral-700 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-300'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="lg:col-span-8 space-y-4">
          {filteredThreads.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[#111318]">
              No discussions in this category yet. Start the conversation on the right.
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const threadComments = comments.filter((c) => c.discussionId === thread.id);
              const isFollowing = followedDiscussionIds.includes(thread.id);

              return (
                <article
                  key={thread.id}
                  className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-neutral-800 dark:text-neutral-200">
                        {thread.categoryName}
                      </span>
                      <span>·</span>
                      <span>{thread.authorName}</span>
                      {thread.isPinned && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium">
                            <Pin className="h-3 w-3" /> Pinned
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleFollowDiscussion(thread.id)}
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          isFollowing ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-500 hover:text-neutral-900'
                        }`}
                      >
                        <Bell className="h-3.5 w-3.5" />
                        {isFollowing ? 'Following' : 'Follow'} ({thread.followersCount})
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setReportingId((prev) => (prev === thread.id ? null : thread.id))
                        }
                        className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-red-600"
                      >
                        <Flag className="h-3.5 w-3.5" />
                        Report
                      </button>
                    </div>
                  </div>

                  <h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
                    {thread.title}
                  </h2>

                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {thread.body}
                  </p>

                  {reportingId === thread.id && (
                    <div className="flex flex-col items-stretch gap-2 rounded-lg border border-red-200 bg-red-50/50 sm:flex-row sm:items-center p-2.5 dark:border-red-900/50 dark:bg-red-950/20">
                      <input
                        type="text"
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        placeholder="Describe rule violation or live answer leak..."
                        className="flex-1 rounded border border-red-200 bg-white px-2.5 py-1.5 text-xs dark:border-red-900 dark:bg-neutral-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!reportReason.trim()) return;
                          createReport({
                            targetType: 'DISCUSSION',
                            targetId: thread.id,
                            targetLabel: thread.title,
                            reason: reportReason.trim(),
                          });
                          setReportingId(null);
                          setReportReason('');
                        }}
                        className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Submit Report
                      </button>
                    </div>
                  )}

                  {threadComments.length > 0 && (
                    <div className="space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                      {threadComments.map((c) => (
                        <div key={c.id} className="text-xs leading-relaxed">
                          <span className="font-semibold text-neutral-900 dark:text-white">
                            {c.authorName}
                          </span>
                          {c.authorRole && (
                            <span className="ml-1.5 text-[11px] text-blue-600 dark:text-blue-400">
                              ({c.authorRole})
                            </span>
                          )}
                          <span className="ml-2 text-neutral-600 dark:text-neutral-400">{c.body}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="text"
                      aria-label={`Reply to ${thread.title}`}
                      value={replyDrafts[thread.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [thread.id]: e.target.value }))
                      }
                      placeholder="Add a constructive reply..."
                      className="flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const text = replyDrafts[thread.id] || '';
                        if (!text.trim()) return;
                        addDiscussionComment(thread.id, text);
                        setReplyDrafts((prev) => ({ ...prev, [thread.id]: '' }));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                    >
                      <Send className="h-3 w-3" />
                      Reply
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>

        <aside className="lg:col-span-4">
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4"
          >
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                Start a Category Thread
              </h2>
            </div>

            <div>
              <label htmlFor="disc-cat" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Discipline
              </label>
              <select
                id="disc-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="disc-title" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Topic Title
              </label>
              <input
                id="disc-title"
                type="text"
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ask or share a reference topic..."
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="disc-body" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Details
              </label>
              <textarea
                id="disc-body"
                required
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Cite sources or concepts cleanly..."
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Publish Discussion
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
};
