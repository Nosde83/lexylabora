import type { Employee, WorkerTaskRecord } from '../types';

export interface TaskDeadlineStatus {
  daysLeft: number | null;
  thresholdDays: number;
  state: 'none' | 'within_threshold' | 'due_today' | 'overdue';
}

export function getLocalTodayIso(nowDate: Date = new Date()): string {
  const year = nowDate.getFullYear();
  const month = String(nowDate.getMonth() + 1).padStart(2, '0');
  const day = String(nowDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeTaskDeadlineStatus(
  task: Pick<
    WorkerTaskRecord,
    'dueDate' | 'status' | 'priority' | 'reminderThresholdDays' | 'deletedAtIso'
  >,
  nowDate: Date = new Date()
): TaskDeadlineStatus {
  const thresholdDays = Math.max(
    1,
    Math.min(
      30,
      Math.round(
        typeof task.reminderThresholdDays === 'number' && task.reminderThresholdDays >= 1
          ? task.reminderThresholdDays
          : task.priority === 'Normal'
          ? 1
          : 2
      )
    )
  );
  const isActive =
    !task.deletedAtIso &&
    (task.status === 'aguarda_aceitacao' ||
      task.status === 'aguarda_aprovacao' ||
      task.status === 'em_curso');
  if (!isActive || !task.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) {
    return { daysLeft: null, thresholdDays, state: 'none' };
  }
  const todayMidnight = Date.UTC(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  );
  const [y, m, d] = task.dueDate.split('-').map((n) => parseInt(n, 10));
  const dueMidnight = Date.UTC(y, m - 1, d);
  const daysLeft = Math.round((dueMidnight - todayMidnight) / 86400000);
  if (daysLeft < 0) return { daysLeft, thresholdDays, state: 'overdue' };
  if (daysLeft === 0) return { daysLeft, thresholdDays, state: 'due_today' };
  if (daysLeft <= thresholdDays) return { daysLeft, thresholdDays, state: 'within_threshold' };
  return { daysLeft, thresholdDays, state: 'none' };
}

export function findLinkedEmployeeForUser(
  employees: Employee[],
  userEmail: string,
  isWorkspaceOwner = false
): Employee | null {
  const active = employees.filter((e) => e.status !== 'Cessado');
  const normEmail = (userEmail || '').trim().toLowerCase();

  if (normEmail) {
    const emailMatches = active.filter(
      (e) => (e.email || '').trim().toLowerCase() === normEmail
    );
    if (emailMatches.length > 0) {
      return emailMatches.find((e) => Boolean(e.isAdminWorker)) || emailMatches[0];
    }
  }

  if (isWorkspaceOwner) {
    const adminMarked = active.filter((e) => Boolean(e.isAdminWorker));
    if (adminMarked.length > 0) {
      return adminMarked[0];
    }
  }

  return null;
}
