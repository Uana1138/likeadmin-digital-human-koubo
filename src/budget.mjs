import { join } from 'node:path';
import { optionalJson, projectDirectory, withLock, writeJson } from './production.mjs';

const rounded = value => Number(value.toFixed(8));
const validPoints = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function summary(state) {
  const entries = Object.values(state.entries);
  const actualPoints = rounded(entries.reduce((sum, entry) => sum + (entry.actualPoints ?? 0), 0));
  const reservedPoints = rounded(entries.reduce((sum, entry) => sum + (entry.actualPoints === undefined ? entry.points : 0), 0));
  return {
    limitPoints: state.limitPoints, actualPoints, reservedPoints,
    availablePoints: state.limitPoints == null ? null : rounded(state.limitPoints - actualPoints - reservedPoints),
    unsettledVariableTasks: entries.filter(entry => entry.variable && entry.actualPoints === undefined).length,
    overrun: entries.some(entry => !entry.variable && entry.actualPoints > entry.points),
  };
}

export function makeBudget({ workDir }) {
  async function update(project, action) {
    const directory = projectDirectory(workDir, project);
    return withLock(directory, '.budget-lock', async () => {
      const file = join(directory, 'budget.json');
      const state = await optionalJson(file, { limitPoints: null, entries: {} });
      const result = await action(state);
      if (result.changed) await writeJson(file, state);
      return summary(state);
    });
  }

  async function status({ project, limitPoints }) {
    return update(project, state => {
      if (limitPoints === undefined) return {};
      if (!validPoints(limitPoints)) throw new Error('请输入有效的项目积分上限。');
      const current = summary(state);
      if (current.unsettledVariableTasks || limitPoints < rounded(current.actualPoints + current.reservedPoints)) {
        throw new Error('先核对现有任务结算。项目上限不能低于实扣与尚未结算的预留合计。');
      }
      state.limitPoints = limitPoints;
      return { changed: true };
    });
  }

  async function reserve(project, entries) {
    return update(project, state => {
      const current = summary(state);
      if (current.overrun) throw new Error('账单存在超过报价的任务，已暂停本项目新增付费提交，请先核对原任务。');
      if (current.limitPoints != null && entries.some(entry => entry.variable)) {
        throw new Error('该操作可能按生成结果结算，无法保证项目积分上限，当前项目禁止提交。');
      }
      for (const entry of entries) {
        if (Object.hasOwn(state.entries, entry.id)) throw new Error('该付费提交已预留，请查询原任务。');
        state.entries[entry.id] = { points: entry.points, variable: Boolean(entry.variable) };
      }
      if (summary(state).availablePoints < 0) throw new Error('本次预留会超过项目总积分上限。');
      return { changed: true };
    });
  }

  async function settle(project, id, actualPoints) {
    if (!validPoints(actualPoints)) return;
    return update(project, state => {
      if (!Object.hasOwn(state.entries, id)) return {};
      if (state.entries[id].actualPoints === actualPoints) return {};
      state.entries[id].actualPoints = actualPoints;
      return { changed: true };
    });
  }

  return { status, reserve, settle };
}
