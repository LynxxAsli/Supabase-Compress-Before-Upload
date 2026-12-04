import type { SupabaseClient } from "@supabase/supabase-js"

export type Kind = "image" | "gif" | "text" | "video" | "audio" | "packed" | "other"

export interface ShrinkOptions {
  format: "webp" | "avif" | "jpeg"
  quality: number
  maxSide: number
  maxBytes: number
  gzipText: boolean
  gzipOther: boolean
  minSavings: number
}

export interface ShrinkResult {
  file: File
  name: string
  type: string
  before: number
  after: number
  saved: number
  ratio: number
  kind: Kind
  changed: boolean
  note: string
  width?: number
  height?: number
  gzip?: boolean
}

export const DEFAULTS: Readonly<ShrinkOptions>
export function extOf(name: string): string
export function withExt(name: string, ext: string): string
export function classify(name: string, type?: string): Kind
export function formatBytes(n: number): string
export function parseBytes(input: string | number | null | undefined): number
export function fitSize(width: number, height: number, maxSide: number): { width: number; height: number }
export function shrinkFile(input: File | Blob, options?: Partial<ShrinkOptions> & { name?: string }): Promise<ShrinkResult>
export function shrinkFiles(
  files: Iterable<File> | ArrayLike<File>,
  options?: Partial<ShrinkOptions>,
  onProgress?: (done: number, total: number, result: ShrinkResult) => void,
): Promise<ShrinkResult[]>
export function gzip(blob: Blob): Promise<Blob>
export function gunzip(blob: Blob): Promise<Blob>
export function readShrunk(blob: Blob, name?: string): Promise<Blob>
export function uploadShrunk(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
  file: File | Blob,
  options?: Partial<ShrinkOptions> & { upsert?: boolean; cacheControl?: string },
): Promise<{ path: string; publicUrl: string; result: ShrinkResult }>
