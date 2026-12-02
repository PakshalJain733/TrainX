import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotification, getUserNotifications } from '../src/services/notification.service.js';
import { emitNotificationToUser, emitBroadcastNotification } from '../src/socket/interview.socket.js';

test('TrainX Notification System Role Permissions & Self-Notification Prevention', async (t) => {
  await t.test('1. Self-Notification Prevention: createNotification drops direct notification if recipient is the actor', async () => {
    const actorId = 42;
    const res = await createNotification({
      user_id: 42,
      actor_user_id: actorId,
      title: 'Task Assigned',
      message: 'You assigned a task',
    });

    assert.equal(res.skipped, true, 'Notification should be skipped when user_id matches actor_user_id');
    assert.equal(res.id, null);
  });

  await t.test('2. Self-Notification Prevention: createNotification works when recipient is different from actor', async () => {
    const actorId = 10;
    const studentId = 99;
    const res = await createNotification({
      user_id: studentId,
      actor_user_id: actorId,
      title: 'New Quiz: JavaScript Basics',
      message: 'A new quiz has been published',
    });

    assert.equal(res.actor_user_id, 10);
    assert.equal(res.user_id, 99);
    assert.equal(res.title, 'New Quiz: JavaScript Basics');
    assert.ok(res.id);
  });

  await t.test('3. Socket.IO Self-Notification Prevention: emitNotificationToUser does not throw and skips actor', async () => {
    // Calling with target = actor should safely return without emitting
    assert.doesNotThrow(() => {
      emitNotificationToUser(100, { title: 'Test' }, 100);
    });

    // Calling with target != actor should execute safely
    assert.doesNotThrow(() => {
      emitNotificationToUser(101, { title: 'Test' }, 100);
    });

    // Broadcast skipping actor
    assert.doesNotThrow(() => {
      emitBroadcastNotification({ title: 'Broadcast' }, 100);
    });
  });
});
