import { query } from '../config/db.js';
import { createNotification } from '../services/notification.service.js';
import { isTaskPublished } from '../utils/taskSchedule.js';

let intervalId = null;
let isRunning = false;

/**
 * Dispatch student & mentor assignment notifications for a single batch task.
 * Shared between immediate creation in `createBatchTask` and delayed release
 * in the task scheduler.
 */
export async function dispatchBatchTaskNotifications({
  task,
  batchName,
  collegeId,
  actorUserId = null,
  creatorName = 'Administrator',
  creatorRole = 'Admin',
}) {
  if (!task || !task.batch_id) return;

  const cleanBatchId = Number(task.batch_id);
  const title = String(task.title || '').trim();
  const taskTopic = task.topic || 'General Assignment';
  const taskPoints = task.points ?? 100;
  const taskDeadline = task.deadline || '';

  const studentRows = await query(
    `SELECT DISTINCT u.id
     FROM users u
     LEFT JOIN student_batches sb ON sb.user_id = u.id
     LEFT JOIN students s ON s.user_id = u.id
     WHERE (sb.batch_id = ? OR s.batch_id = ?)
       AND u.role = 'student'
       AND COALESCE(u.is_active, 1) = 1`,
    [cleanBatchId, cleanBatchId]
  );

  const mentorRows = await query(
    `SELECT DISTINCT u.id
     FROM users u
     WHERE u.role = 'mentor'
       AND COALESCE(u.is_active, 1) = 1
       AND (
         EXISTS (SELECT 1 FROM mentor_assignments ma WHERE ma.batch_id = ? AND ma.mentor_id = u.id)
         OR EXISTS (SELECT 1 FROM batch_trainers bt WHERE bt.batch_id = ? AND bt.user_id = u.id)
         OR EXISTS (SELECT 1 FROM batches b WHERE b.id = ? AND (b.mentor_id = u.id OR LOWER(b.mentor) = LOWER(u.name) OR LOWER(b.mentor) = LOWER(u.email)))
       )`,
    [cleanBatchId, cleanBatchId, cleanBatchId]
  );

  const studentTaskNoticeTitle = `New Task: ${title}`;
  const studentTaskNoticeMsg = `A new task "${title}" (${taskTopic}) has been assigned to batch "${batchName}". Points: ${taskPoints}. Due: ${taskDeadline || 'No deadline'}.`;

  const mentorTaskNoticeTitle = `Batch Task Assigned: ${title}`;
  const mentorTaskNoticeMsg = `A scheduled task "${title}" has now been released to your batch "${batchName}". Points: ${taskPoints}. Due: ${taskDeadline || 'No deadline'}.`;

  if (Array.isArray(studentRows)) {
    for (const stu of studentRows) {
      if (stu.id && (!actorUserId || Number(stu.id) !== Number(actorUserId))) {
        await createNotification({
          user_id: stu.id,
          actor_user_id: actorUserId,
          college_id: collegeId || 1,
          title: studentTaskNoticeTitle,
          message: studentTaskNoticeMsg,
          type: 'task',
          category: 'Task',
          priority: 'High Priority',
          target: batchName,
          created_by: actorUserId,
          created_by_name: creatorName,
          sender_role: creatorRole,
          action_url: '/student/batches',
          action_label: 'Solve Task',
          action_color: 'primary',
        }).catch(() => {});
      }
    }
  }

  if (Array.isArray(mentorRows)) {
    for (const mentor of mentorRows) {
      if (mentor.id && (!actorUserId || Number(mentor.id) !== Number(actorUserId))) {
        await createNotification({
          user_id: mentor.id,
          actor_user_id: actorUserId,
          college_id: collegeId || 1,
          title: mentorTaskNoticeTitle,
          message: mentorTaskNoticeMsg,
          type: 'task',
          category: 'Task',
          priority: 'Normal',
          target: batchName,
          created_by: actorUserId,
          created_by_name: creatorName,
          sender_role: creatorRole,
          action_url: '/mentor/batches',
          action_label: 'View Batch',
          action_color: 'secondary',
        }).catch(() => {});
      }
    }
  }
}

/**
 * Checks for scheduled batch tasks whose release time has arrived and
 * dispatches assignment notifications once per task.
 */
export async function checkAndReleaseScheduledTasks() {
  if (isRunning) return 0;
  isRunning = true;
  let releasedCount = 0;

  try {
    const pendingTasks = await query(
      `SELECT bt.*, b.name AS batch_name, b.college_id,
              u.name AS creator_name, u.role AS creator_role
       FROM batch_tasks bt
       JOIN batches b ON bt.batch_id = b.id
       LEFT JOIN users u ON bt.created_by = u.id
       WHERE bt.scheduled_at IS NOT NULL
         AND TRIM(bt.scheduled_at) != ''
         AND COALESCE(bt.schedule_notified, 0) = 0
       ORDER BY bt.id ASC
       LIMIT 100`
    );

    if (!Array.isArray(pendingTasks) || pendingTasks.length === 0) return 0;

    for (const task of pendingTasks) {
      if (!isTaskPublished(task.scheduled_at)) continue;

      // Claim atomically so duplicate ticks/instances don't double-notify
      const claim = await query(
        `UPDATE batch_tasks
         SET schedule_notified = 1
         WHERE id = ? AND COALESCE(schedule_notified, 0) = 0`,
        [task.id]
      );
      if (!claim || claim.affectedRows === 0) continue;

      try {
        await dispatchBatchTaskNotifications({
          task,
          batchName: task.batch_name || `Batch #${task.batch_id}`,
          collegeId: task.college_id || 1,
          actorUserId: task.created_by || null,
          creatorName: task.creator_name || 'Administrator',
          creatorRole: task.creator_role || 'Admin',
        });
        releasedCount += 1;
        console.log(`📢 [TaskScheduler] Released scheduled task #${task.id} "${task.title}" (scheduled_at=${task.scheduled_at}).`);
      } catch (notifErr) {
        console.warn(`[TaskScheduler] Failed to notify task #${task.id}:`, notifErr.message);
      }
    }
  } catch (err) {
    // Gracefully skip if columns haven't been migrated yet
    if (!/Unknown column/i.test(err?.message || '')) {
      console.warn('[TaskScheduler] Check error:', err.message);
    }
  } finally {
    isRunning = false;
  }

  return releasedCount;
}

export function initTaskScheduler() {
  if (intervalId) return;
  console.log('⏰ [TaskScheduler] Scheduled batch task release watcher initialized (30s interval, IST).');

  checkAndReleaseScheduledTasks().catch(() => {});

  intervalId = setInterval(() => {
    checkAndReleaseScheduledTasks().catch(() => {});
  }, 30000);
}

export function stopTaskScheduler() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
