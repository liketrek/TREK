import { ADDON_IDS } from '../../addons';
import { Users } from '../../db/entities/Users.entity';
import type { UsersRepository } from '../../db/repositories/Users.repository';
import type { User } from '../../types';
import { AddonsService } from '../addons/addons.service';
import { TripAddonsService } from '../addons/trip-addons.service';
import { BudgetService } from '../budget/budget.service';
import { DomainError } from '../common/domain-error';
import { restTripWriter, type TripWriter } from '../common/trip-writer';
import { RealtimeService } from '../realtime/realtime.service';
import { TripMembersService } from './trip-members.service';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';

/**
 * The roster writes of a trip, one method per use case, for REST and MCP alike.
 *
 * Each runs the write through TripMembersService, whose methods stay silent
 * building blocks, and sends what the room needs once it is committed. Before
 * this only the MCP tools announced a member coming or going, and only REST sent
 * the invitation, so a tab never learnt of a member added in the planner, and a
 * person added through MCP was never told.
 *
 * The callers keep their own gates (trip access, member_manage, owner only),
 * which already agreed.
 */
@Injectable()
export class TripMemberWritesService {
  constructor(
    private readonly roster: TripMembersService,
    private readonly budget: BudgetService,
    private readonly realtime: RealtimeService,
    @InjectRepository(Users) private readonly users: UsersRepository,
    private readonly addons: AddonsService,
    private readonly tripAddons: TripAddonsService,
  ) {}

  /** REST's writer for a roster change: the room minus the tab that sent the request. */
  restWriter(tripId: string | number, user: Pick<User, 'id' | 'role'>, socketId: string | undefined): TripWriter {
    return restTripWriter(this.realtime, tripId, user, socketId);
  }

  /** Puts an account on the trip: the room gets the member, the person an invitation. */
  async addMember(tripId: string | number, identifier: string, tripOwnerId: number, writer: TripWriter) {
    const result = await this.roster.addMember(tripId, identifier, tripOwnerId, writer.userId);
    writer.events.emit('member:added', { member: result.member });
    await this.tripAddons.reattachJoinedMember(Number(tripId), result.targetUserId);
    // The invitation names who sent it by name, as the route does with its session user.
    const actor = { id: writer.userId, username: (await this.users.findById(writer.userId))?.username ?? '' };
    this.roster.notifyInvite(String(tripId), actor, result.targetUserId, result.tripTitle, result.member.email);
    return result;
  }

  /**
   * Takes somebody off the trip, the writer themselves included when they leave.
   * A guest has no account and belongs to this one trip, so taking a guest off
   * is deleting them: their share of every expense goes to the rest of its split,
   * as when the guest list deletes them. Taking only the membership away left the
   * guest on every expense they shared, with nobody left who could change that (#3401).
   * Deleting a guest is the owner's call, as on the guest list, so member_manage
   * alone does not reach it.
   */
  async removeMember(tripId: number, targetUserId: number, writer: TripWriter): Promise<void> {
    if (await this.roster.guestOfTrip(tripId, targetUserId)) {
      if ((await this.roster.ownerIdOf(tripId)) !== writer.userId) {
        throw new DomainError(403, 'Only the owner can manage guests', {
          mcpMessage: 'Only the trip owner can manage guests.',
        });
      }
      await this.deleteGuest(tripId, targetUserId, writer);
      return;
    }
    await this.roster.removeMember(tripId, targetUserId, writer.userId);
    writer.events.emit('member:removed', { userId: targetUserId });
    // After the event, which tells the one taken off to leave: their sockets
    // already in the trip's room must not keep hearing it.
    await this.realtime.recheckTripAccess({ tripId, userId: targetUserId });
  }

  /** A companion without an account. No invitation: a guest has no inbox. */
  async createGuest(tripId: string | number, name: string, writer: TripWriter) {
    const created = await this.roster.createGuest(tripId, name, writer.userId);
    writer.events.emit('member:added', { member: created.member });
    return created;
  }

  /** False for somebody who is no guest of this trip. The event carries the id and the new name, never the row. */
  async renameGuest(tripId: string | number, guestId: number, name: string, writer: TripWriter): Promise<boolean> {
    if (!(await this.roster.renameGuest(tripId, guestId, name))) return false;
    writer.events.emit('member:updated', { member: { id: guestId, username: name.trim() } });
    return true;
  }

  /**
   * False for somebody who is no guest of this trip. Deleting a guest hands their
   * share of every expense they were part of to the rest of its split, and clears
   * them as the legacy payer of any expense, so each of those expenses goes out
   * again after the member, as it now reads, while the trip has Costs on.
   */
  async deleteGuest(tripId: string | number, guestId: number, writer: TripWriter): Promise<boolean> {
    const costsOn = await this.addons.isEnabledForTrip(Number(tripId), ADDON_IDS.BUDGET);
    // Read first: the rows that name the guest go with the guest.
    const shared = costsOn
      ? (await this.budget.listBudgetItems(tripId))
          .filter(
            (item) => item.paid_by_user_id === guestId || item.members?.some((member) => member.user_id === guestId),
          )
          .map((item) => item.id)
      : [];
    if (!(await this.roster.deleteGuest(tripId, guestId))) return false;
    writer.events.emit('member:removed', { userId: guestId });
    const resplit = await Promise.all(shared.map((itemId) => this.budget.getBudgetItem(itemId, tripId)));
    for (const item of resplit) {
      if (item) writer.events.emit('budget:updated', { item });
    }
    return true;
  }
}
