"use client";

import { useCallback, useState } from "react";
import {
  AdminApiError,
  deleteJob,
  updateJobStatus,
  type AdminJobMutationResult,
} from "@/lib/jobs/admin-client";
import type { JobStatus } from "@/lib/jobs/guards";

export interface JobRowError {
  jobId: string;
  status: number | null;
  message: string;
}

function formatMutationError(
  err: unknown,
  action: "update" | "delete"
): { status: number | null; message: string } {
  if (err instanceof AdminApiError) {
    if (err.status === 409) {
      return { status: 409, message: err.message || "Transition or retry limit blocked." };
    }
    if (err.status === 404) {
      return { status: 404, message: "Job no longer exists; list synced." };
    }
    if (err.status === 503) {
      return { status: 503, message: "Admin mutation auth is not configured on server." };
    }
    return { status: err.status, message: err.message };
  }
  return {
    status: null,
    message: action === "delete" ? "Failed to delete job." : "Failed to update job status.",
  };
}

export function useJobRowActions<T extends { id: string; status: JobStatus; retries: number }>(
  setJobs: React.Dispatch<React.SetStateAction<T[]>>
) {
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [rowError, setRowError] = useState<JobRowError | null>(null);

  const lock = useCallback((jobId: string) => {
    setPendingIds((prev) => new Set(prev).add(jobId));
  }, []);

  const unlock = useCallback((jobId: string) => {
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.delete(jobId);
      return next;
    });
  }, []);

  const handleStatusChange = useCallback(
    async (jobId: string, nextStatus: JobStatus) => {
      if (pendingIds.has(jobId)) return;
      lock(jobId);
      setRowError((prev) => (prev?.jobId === jobId ? null : prev));

      try {
        const updated: AdminJobMutationResult = await updateJobStatus(jobId, nextStatus);
        setJobs((prev) =>
          prev.map((job) =>
            job.id === jobId
              ? { ...job, status: updated.status, retries: updated.retries }
              : job
          )
        );
      } catch (err) {
        const mapped = formatMutationError(err, "update");
        setRowError({ jobId, ...mapped });
      } finally {
        unlock(jobId);
      }
    },
    [lock, pendingIds, setJobs, unlock]
  );

  const handleDelete = useCallback(
    async (jobId: string) => {
      if (pendingIds.has(jobId)) return;
      lock(jobId);
      setRowError((prev) => (prev?.jobId === jobId ? null : prev));

      try {
        await deleteJob(jobId);
        setJobs((prev) => prev.filter((job) => job.id !== jobId));
      } catch (err) {
        const mapped = formatMutationError(err, "delete");
        if (mapped.status === 404) {
          setJobs((prev) => prev.filter((job) => job.id !== jobId));
        }
        setRowError({ jobId, ...mapped });
      } finally {
        unlock(jobId);
      }
    },
    [lock, pendingIds, setJobs, unlock]
  );

  return {
    pendingIds,
    rowError,
    clearRowError: () => setRowError(null),
    handleStatusChange,
    handleDelete,
  };
}
