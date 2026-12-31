import { query } from '../config/db.js';

/**
 * Migration: 20261231_reset_practice_study_plans_id.js
 * Description: Clears existing practice_study_plans rows and resets AUTO_INCREMENT to 1
 *              so newly created plans start at ID 1 (/admin/practice/plan/1).
 */
export async function up() {
  console.log('[Migration] Resetting practice_study_plans and AUTO_INCREMENT to 1...');

  await query('DELETE FROM practice_plan_item_progress').catch(() => {});
  await query('DELETE FROM practice_plan_items').catch(() => {});
  await query('UPDATE practice_problems SET study_plan_id = NULL WHERE study_plan_id IS NOT NULL').catch(() => {});
  await query('DELETE FROM practice_study_plans');
  await query('ALTER TABLE practice_study_plans AUTO_INCREMENT = 1');

  console.log('[Migration] practice_study_plans reset complete (next plan ID = 1).');
}
