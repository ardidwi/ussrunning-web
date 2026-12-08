"use server";
import {checkInScan} from './check-in-service';
/** Staff scan for the selected run: Member Card, USS ID or a legacy Event Pass QR. */
export async function scanEventPass(value:unknown){return checkInScan(value);}
