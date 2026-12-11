"use server";
import {checkInScan,checkInStatus} from './check-in-service';
import {addWalkIn} from './walk-in-service';
/** Staff scan for the selected run: Member Card, USS ID or a legacy Event Pass QR. */
export async function scanEventPass(value:unknown){return checkInScan(value);}
/** Reconcile an uncertain scan without creating or changing attendance. */
export async function readCheckInStatus(value:unknown){return checkInStatus(value);}
/** Staff confirmed "Add as walk-in" for a scanned Member Card / USS ID (migration 033). */
export async function addWalkInScan(value:unknown){return addWalkIn(value);}
