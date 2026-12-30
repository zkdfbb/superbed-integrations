/// <reference types="node" />
import { Buffer } from "node:buffer";
import { Readable } from "node:stream";

export interface ProviderOptions {
  apiKey: string;
  /** Only public, non-sensitive assets may be uploaded. Must be true. */
  publicAssets: true;
  region?: "international" | "china";
  folderId?: string;
  maxBytes?: number;
  timeoutMs?: number;
  maxConcurrent?: number;
  maxQueued?: number;
}
export interface UploadFile {
  hash: string;
  mime: string;
  buffer?: Buffer;
  stream?: Readable;
  url?: string;
  sizeInBytes?: number;
  size?: number;
  path?: string;
  provider_metadata?: {
    superbedVersion: 1;
    superbedRegion: "international" | "china";
    superbedFileId: string;
  };
}
type EmptyOptions = Record<string, never>;
export interface Provider {
  upload(file: UploadFile, options?: EmptyOptions): Promise<void>;
  uploadStream(file: UploadFile, options?: EmptyOptions): Promise<void>;
  delete(file: UploadFile, options?: EmptyOptions): Promise<void>;
  replace(newFile: UploadFile, oldFile: UploadFile, options?: EmptyOptions): Promise<void>;
  replaceStream(newFile: UploadFile, oldFile: UploadFile, options?: EmptyOptions): Promise<void>;
  checkFileSize(file: UploadFile, options?: { sizeLimit?: number }): void;
  isPrivate(): false;
  getSignedUrl<T>(file: T): T;
}
export function init(options: ProviderOptions): Provider;
