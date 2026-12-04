const { getProjectState } = require('./projectStateService');

/**
 * Deterministically analyze project task dependencies and state transitions.
 * No LLM is used for graph traversal or reachability calculations.
 *
 * @param {Array<object>} tasks - List of task objects
 * @param {Array<object>} dependencies - List of dependency objects ({ blocked_task, blocking_task })
 * @param {object} [options] - Additional options ({ delayedTaskTitles: string[] })
 * @returns {object} Deterministic dependency intelligence analysis
 */
function analyzeDependencies(tasks = [], dependencies = [], options = {}) {
  const taskByTitle = new Map();
  const taskById = new Map();

  for (const t of tasks) {
    const title = (t.title || '').trim();
    if (title) {
      taskByTitle.set(title, t);
    }
    const id = t.id || (t._id ? t._id.toString() : null);
    if (id) {
      taskById.set(id, t);
    }
  }

  // Forward edges: blocking -> dependents (who depends on this task)
  const dependentsMap = new Map();
  // Reverse edges: blocked -> prerequisites (tasks this task depends on)
  const prerequisitesMap = new Map();

  function ensureNode(title) {
    if (!dependentsMap.has(title)) dependentsMap.set(title, new Set());
    if (!prerequisitesMap.has(title)) prerequisitesMap.set(title, new Set());
  }

  for (const title of taskByTitle.keys()) {
    ensureNode(title);
  }

  // Populate from dependencies array
  for (const dep of dependencies) {
    const blocked = (dep.blocked_task || '').trim();
    const blocking = (dep.blocking_task || '').trim();
    if (blocked && blocking) {
      ensureNode(blocked);
      ensureNode(blocking);
      dependentsMap.get(blocking).add(blocked);
      prerequisitesMap.get(blocked).add(blocking);
    }
  }

  // Populate from task.dependsOn array if present
  for (const [title, task] of taskByTitle.entries()) {
    if (Array.isArray(task.dependsOn)) {
      for (const req of task.dependsOn) {
        const blocking = (typeof req === 'string' ? req : req.title || '').trim();
        if (blocking) {
          ensureNode(title);
          ensureNode(blocking);
          dependentsMap.get(blocking).add(title);
          prerequisitesMap.get(title).add(blocking);
        }
      }
    }
  }

  // Cycle Detection (Tarjan / DFS)
  const visited = new Map(); // 0 = unvisited, 1 = visiting, 2 = visited
  const cycleNodes = new Set();
  const detectedCycles = [];

  function dfsDetectCycle(node, path = []) {
    visited.set(node, 1);
    const currPath = [...path, node];

    for (const neighbor of dependentsMap.get(node) || []) {
      const state = visited.get(neighbor) || 0;
      if (state === 1) {
        // Cycle detected
        const cycleStartIndex = currPath.indexOf(neighbor);
        const cycle = currPath.slice(cycleStartIndex).concat(neighbor);
        detectedCycles.push(cycle);
        for (const n of cycle) cycleNodes.add(n);
      } else if (state === 0) {
        dfsDetectCycle(neighbor, currPath);
      }
    }
    visited.set(node, 2);
  }

  for (const node of dependentsMap.keys()) {
    if ((visited.get(node) || 0) === 0) {
      dfsDetectCycle(node);
    }
  }

  // 1. Blocked Tasks Detection
  // A task is blocked if it is not 'done' and at least one prerequisite is not 'done'
  const blockedTasks = [];
  const unblockedTasks = [];

  for (const [title, prereqs] of prerequisitesMap.entries()) {
    const task = taskByTitle.get(title);
    if (!task) continue;
    const isDone = task.status === 'done';

    if (prereqs.size > 0 && !isDone) {
      const incompletePrereqs = [];
      for (const pTitle of prereqs) {
        const pTask = taskByTitle.get(pTitle);
        const pStatus = pTask ? pTask.status : 'todo';
        if (pStatus !== 'done') {
          incompletePrereqs.push({
            title: pTitle,
            status: pStatus,
            assignee: pTask ? pTask.assignee : null,
            deadline: pTask ? pTask.deadline : null,
          });
        }
      }

      if (incompletePrereqs.length > 0) {
        blockedTasks.push({
          title,
          status: task.status,
          assignee: task.assignee || null,
          deadline: task.deadline || null,
          blockingPrerequisites: incompletePrereqs,
        });
      } else {
        // All prerequisites completed!
        unblockedTasks.push({
          title,
          previousStatus: task.status,
          recommendedStatus: 'ready_to_start',
          completedPrerequisites: Array.from(prereqs),
        });
      }
    }
  }

  // 2. Identify Delayed Tasks
  const delayedTitles = new Set(options.delayedTaskTitles || []);
  for (const [title, task] of taskByTitle.entries()) {
    if (task.status === 'delayed' || task.status === 'incomplete') {
      delayedTitles.add(title);
    }
    if (task.isDelayed === true) {
      delayedTitles.add(title);
    }
  }

  // 3. Affected Tasks Detection (BFS cascade from delayed tasks)
  const affectedTasks = [];
  const affectedTitles = new Set();

  for (const rootDelayed of delayedTitles) {
    const queue = [{ title: rootDelayed, depth: 0, path: [rootDelayed] }];
    const seen = new Set([rootDelayed]);

    while (queue.length > 0) {
      const { title, depth, path } = queue.shift();

      if (depth > 0) {
        const dependentTask = taskByTitle.get(title);
        const impactType = depth === 1 ? 'direct' : 'indirect';
        affectedTasks.push({
          title,
          impactType,
          depth,
          causalPath: path,
          rootCause: rootDelayed,
          currentStatus: dependentTask ? dependentTask.status : 'todo',
          assignee: dependentTask ? dependentTask.assignee : null,
        });
        affectedTitles.add(title);
      }

      for (const neighbor of dependentsMap.get(title) || []) {
        if (!seen.has(neighbor)) {
          seen.add(neighbor);
          queue.push({
            title: neighbor,
            depth: depth + 1,
            path: [...path, neighbor],
          });
        }
      }
    }
  }

  // 4. Deterministic Risk Detection
  const risks = [];

  for (const cycle of detectedCycles) {
    risks.push({
      type: 'circular_dependency',
      severity: 'critical',
      description: `Circular dependency detected: ${cycle.join(' -> ')}`,
      chain: cycle,
    });
  }

  for (const delayedTitle of delayedTitles) {
    const directDependents = Array.from(dependentsMap.get(delayedTitle) || []);
    if (directDependents.length > 0) {
      risks.push({
        type: 'delayed_blocker',
        severity: directDependents.length > 1 ? 'high' : 'medium',
        description: `Task '${delayedTitle}' is delayed and blocks: ${directDependents.join(', ')}`,
        blockingTask: delayedTitle,
        affectedDependents: directDependents,
      });
    }
  }

  for (const blocked of blockedTasks) {
    if (blocked.status === 'in_progress') {
      risks.push({
        type: 'blocked_in_progress',
        severity: 'high',
        description: `Task '${blocked.title}' is marked in_progress but has unfinished prerequisites: ${blocked.blockingPrerequisites.map((p) => p.title).join(', ')}`,
      });
    }
  }

  // 5. Dependency Chains (Longest dependent paths)
  const dependencyChains = [];
  function findChains(node, currentChain = []) {
    const chain = [...currentChain, node];
    const neighbors = Array.from(dependentsMap.get(node) || []);
    if (neighbors.length === 0) {
      if (chain.length > 1) dependencyChains.push(chain);
    } else {
      for (const n of neighbors) {
        if (!currentChain.includes(n)) {
          findChains(n, chain);
        }
      }
    }
  }

  // Start chain traversal from root nodes (in-degree == 0)
  for (const [node, prereqs] of prerequisitesMap.entries()) {
    if (prereqs.size === 0 && (dependentsMap.get(node) || new Set()).size > 0) {
      findChains(node);
    }
  }

  return {
    totalTasks: taskByTitle.size,
    blockedTasks,
    unblockedTasks,
    affectedTasks,
    risks,
    dependencyChains,
  };
}

/**
 * Retrieve project state from database and compute deterministic dependency intelligence.
 */
async function computeProjectIntelligence(projectId, modelOverrides = {}) {
  const state = await getProjectState(projectId, modelOverrides);
  const tasks = state.activeTasks || [];
  const dependencies = state.dependencies || [];

  const analysis = analyzeDependencies(tasks, dependencies);
  return {
    projectId: state.projectId,
    projectName: state.projectName,
    projectSummary: state.summary,
    ...analysis,
  };
}

module.exports = {
  analyzeDependencies,
  computeProjectIntelligence,
};
