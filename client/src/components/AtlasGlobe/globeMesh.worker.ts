/// <reference lib="webworker" />
/**
 * Builds globe layers off the main thread. The main thread fetches the
 * topology (it owns auth and the API base) and hands it over; this worker
 * triangulates and sends the arrays back as transferables.
 */
import type { Topology } from 'topojson-specification';
import { buildLayer, type BuiltLayer } from './globeMesh';

export interface MeshRequest {
  job: number;
  topo: Topology;
  object: string;
  maxEdge: number;
  /** Status-texture id of topology feature 0; feature n gets idBase + n. */
  idBase: number;
}

export interface MeshResponse {
  job: number;
  layer?: BuiltLayer;
  error?: string;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<MeshRequest>) => {
  const { job, topo, object, maxEdge, idBase } = e.data;
  try {
    const layer = buildLayer(topo, object, maxEdge, (n) => idBase + n);
    const transfer = [
      layer.fill.ll.buffer,
      layer.fill.ref.buffer,
      layer.fill.fid.buffer,
      layer.fill.index.buffer,
      layer.coast.seg.buffer,
      layer.borders.seg.buffer,
    ];
    scope.postMessage({ job, layer } satisfies MeshResponse, transfer);
  } catch (err) {
    scope.postMessage({ job, error: err instanceof Error ? err.message : String(err) } satisfies MeshResponse);
  }
};
