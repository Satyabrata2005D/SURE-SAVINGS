import { assertNonNegativePaise, MoneyPaise } from "../money/money";

export interface RawCategoryRow {
  id: string;
  goalId: string;
  parentCategoryId: string | null;
  categoryName: string;
  archivedAt: string | null;
}

export interface AllocationNode {
  id: string;
  parentId: string | null;
  amountPaise: MoneyPaise;
  children: AllocationNode[];
}

export type AllocationValidationStatus =
  | "VALID"
  | "UNDER_ALLOCATED"
  | "OVER_ALLOCATED"
  | "HIERARCHY_MISMATCH"
  | "OWNERSHIP_ERROR"
  | "CYCLE_ERROR";

export interface AllocationValidationResult {
  status: AllocationValidationStatus;
  targetPaise: MoneyPaise;
  allocatedPaise: MoneyPaise;
  remainingPaise: MoneyPaise;
  canActivate: boolean;
  message: string;
}

/**
 * Checks whether assigning `proposedParentId` to `categoryId` would create a cycle
 * (A -> B -> C -> A) or reference another goal.
 */
export function validateCategoryHierarchyMutation(
  goalId: string,
  categoryId: string,
  proposedParentId: string | null,
  categories: RawCategoryRow[],
): { ok: true } | { ok: false; code: "OWNERSHIP_ERROR" | "CYCLE_ERROR"; message: string } {
  if (!proposedParentId) {
    return { ok: true };
  }
  if (proposedParentId === categoryId) {
    return { ok: false, code: "CYCLE_ERROR", message: "Category cannot be its own parent." };
  }
  const byId = new Map(categories.map((c) => [c.id, c]));
  const target = byId.get(proposedParentId);
  if (!target || target.goalId !== goalId || target.archivedAt !== null) {
    return {
      ok: false,
      code: "OWNERSHIP_ERROR",
      message: "Parent category must belong to the same active goal.",
    };
  }

  // Walk upward from proposedParentId; if we ever reach categoryId, a cycle exists.
  const visited = new Set<string>([categoryId]);
  let cursor: string | null = proposedParentId;
  while (cursor) {
    if (visited.has(cursor)) {
      return {
        ok: false,
        code: "CYCLE_ERROR",
        message: "Circular category hierarchy detected.",
      };
    }
    visited.add(cursor);
    const parent = byId.get(cursor);
    if (!parent) break;
    if (parent.goalId !== goalId) {
      return {
        ok: false,
        code: "OWNERSHIP_ERROR",
        message: "Ancestor category belongs to a different goal.",
      };
    }
    cursor = parent.parentCategoryId;
  }

  return { ok: true };
}

/**
 * Section 3.7.5 / 4.2: Leaf allocations sum bottom-up.
 * A parent with children cannot simultaneously carry a separate direct amount (double counting).
 */
export function calculateAllocatedAmount(node: AllocationNode): MoneyPaise {
  assertNonNegativePaise(node.amountPaise, `category(${node.id})`);
  if (node.children.length === 0) {
    return node.amountPaise;
  }
  if (node.amountPaise !== 0n) {
    throw new Error("Parent allocation cannot duplicate child allocations");
  }
  return node.children.reduce((total, child) => total + calculateAllocatedAmount(child), 0n);
}

export function validateGoalAllocation(
  targetPaise: MoneyPaise,
  rootCategories: AllocationNode[],
  allowUnallocatedActivation = false,
): AllocationValidationResult {
  assertNonNegativePaise(targetPaise, "targetPaise");

  try {
    const allocatedPaise = rootCategories.reduce(
      (sum, category) => sum + calculateAllocatedAmount(category),
      0n,
    );

    if (allocatedPaise > targetPaise) {
      return {
        status: "OVER_ALLOCATED",
        targetPaise,
        allocatedPaise,
        remainingPaise: 0n,
        canActivate: false,
        message: "Category allocations exceed goal target.",
      };
    }

    const remainingPaise = targetPaise - allocatedPaise;
    if (remainingPaise > 0n) {
      return {
        status: "UNDER_ALLOCATED",
        targetPaise,
        allocatedPaise,
        remainingPaise,
        canActivate: allowUnallocatedActivation && targetPaise > 0n,
        message: "Goal has unallocated target remainder.",
      };
    }

    return {
      status: "VALID",
      targetPaise,
      allocatedPaise,
      remainingPaise: 0n,
      canActivate: targetPaise > 0n,
      message: "Goal target is fully allocated.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Hierarchy mismatch";
    return {
      status: "HIERARCHY_MISMATCH",
      targetPaise,
      allocatedPaise: 0n,
      remainingPaise: targetPaise,
      canActivate: false,
      message: msg,
    };
  }
}

export function buildAllocationTree(
  goalId: string,
  categories: RawCategoryRow[],
  leafAllocationsByCategoryId: Map<string, MoneyPaise>,
): { ok: true; roots: AllocationNode[] } | { ok: false; code: "OWNERSHIP_ERROR" | "CYCLE_ERROR"; message: string } {
  const active = categories.filter((c) => c.archivedAt === null);
  for (const cat of active) {
    if (cat.goalId !== goalId) {
      return { ok: false, code: "OWNERSHIP_ERROR", message: "Category belongs to another goal." };
    }
    const check = validateCategoryHierarchyMutation(goalId, cat.id, cat.parentCategoryId, active);
    if (!check.ok) return check;
  }

  const nodeMap = new Map<string, AllocationNode>();
  for (const cat of active) {
    nodeMap.set(cat.id, {
      id: cat.id,
      parentId: cat.parentCategoryId,
      amountPaise: leafAllocationsByCategoryId.get(cat.id) ?? 0n,
      children: [],
    });
  }

  const roots: AllocationNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parentId === null) {
      roots.push(node);
    } else {
      const parent = nodeMap.get(node.parentId);
      if (!parent) {
        return { ok: false, code: "OWNERSHIP_ERROR", message: "Parent category missing or archived." };
      }
      parent.children.push(node);
    }
  }

  return { ok: true, roots };
}
