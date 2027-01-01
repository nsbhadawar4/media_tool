import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import * as service from '../services/calculations/calculationService';
import type { ICalculation } from '../models/Calculation';

/** Smart Calculation. Who owns what comes from the session alone (req.user), never from the request. */

/** An endpoint that answers with the calculation as it is now. */
const respond = (work: (ownerId: string, req: Request) => Promise<ICalculation>, status = 200) =>
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, service.serializeCalculation(await work(req.user!.id, req)), status);
  });
const id = (req: Request) => req.params.id!;
const itemId = (req: Request) => req.params.itemId!;

export const list = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as service.ListInput;
  const { rows, total } = await service.listCalculations(req.user!.id, query);
  sendSuccess(res, rows, 200, { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) });
});

export const create = respond((owner, req) => service.createCalculation(owner, req.body), 201);
export const scan = respond((owner, req) => service.scanBill(owner, req.file!, req.body), 201);
export const attachBill = respond((owner, req) => service.scanBill(owner, req.file!, { id: id(req) }));
export const process = respond((owner, req) => service.readAgain(owner, id(req)));
export const get = respond((owner, req) => service.getCalculation(owner, id(req)));
export const update = respond((owner, req) => service.updateDetails(owner, id(req), req.body));
export const recalculate = respond((owner, req) => service.recalculate(owner, id(req)));
export const complete = respond((owner, req) => service.completeCalculation(owner, id(req), req.body.confirm));
export const duplicate = respond((owner, req) => service.duplicateCalculation(owner, id(req)), 201);
export const archive = respond((owner, req) => service.archiveCalculation(owner, id(req)));
export const unarchive = respond((owner, req) => service.unarchiveCalculation(owner, id(req)));
export const trash = respond((owner, req) => service.trashCalculation(owner, id(req)));
export const restore = respond((owner, req) => service.restoreCalculation(owner, id(req)));

export const addItem = respond((owner, req) => service.addItem(owner, id(req), req.body), 201);
export const updateItem = respond((owner, req) => service.updateItem(owner, id(req), itemId(req), req.body));
export const deleteItem = respond((owner, req) => service.deleteItem(owner, id(req), itemId(req)));
export const restoreItem = respond((owner, req) => service.restoreItem(owner, id(req), itemId(req)));
export const deleteItemForever = respond((owner, req) => service.deleteItemForever(owner, id(req), itemId(req)));

export const deleteForever = asyncHandler(async (req: Request, res: Response) => {
  await service.deleteCalculationForever(req.user!.id, id(req));
  sendSuccess(res, null);
});

export const file = asyncHandler(async (req: Request, res: Response) => {
  const { stream, size, mimeType } = await service.openFile(req.user!.id, id(req));
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Length', size);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Someone's purchases: kept by no cache, shared or not.
  res.setHeader('Cache-Control', 'private, no-store');
  stream.on('error', () => res.destroy());
  stream.pipe(res);
});

export const stats = asyncHandler(async (_req: Request, res: Response) => {
  sendSuccess(res, await service.calculationStats());
});
