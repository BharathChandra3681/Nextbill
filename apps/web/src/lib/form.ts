import {
  useForm,
  type FieldValues,
  type Path,
  type UseFormReturn,
  type DefaultValues,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { toast } from 'sonner';
import { ApiError } from './api';

/** react-hook-form bound to a shared Zod schema. */
export function useZodForm<S extends z.ZodType<FieldValues, FieldValues>>(
  schema: S,
  defaultValues: DefaultValues<z.input<S>>,
) {
  return useForm<z.input<S>, unknown, z.output<S>>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(schema as any) as any,
    defaultValues,
    mode: 'onTouched',
  });
}

/** Shows server-side field errors on the form, or a toast for general errors. */
export function applyServerErrors<T extends FieldValues>(
  form: UseFormReturn<T, unknown, FieldValues>,
  err: unknown,
) {
  if (err instanceof ApiError && err.fields) {
    for (const [k, msg] of Object.entries(err.fields)) form.setError(k as Path<T>, { message: msg });
    toast.error(err.message);
  } else {
    toast.error(err instanceof Error ? err.message : 'Something went wrong');
  }
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}
