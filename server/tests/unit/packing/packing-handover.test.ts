import { DomainError } from '../../../src/nest/common/domain-error';
import { foreignBringers, refuseForeignHandover } from '../../../src/nest/packing/packing-handover';

import { describe, expect, it } from 'vitest';

describe('foreignBringers', () => {
  it('PACKING-HANDOVER-001: lists each other member named on a Common item once, leaving out the writer', () => {
    expect(
      foreignBringers(
        [{ owner_id: 2 }, { owner_id: 1 }, { owner_id: 2, is_private: 0 }, { owner_id: 3 }, { owner_id: null }, {}],
        1,
      ),
    ).toEqual([2, 3]);
  });

  it('PACKING-HANDOVER-002: a private item for the writer passes, one for someone else is refused', () => {
    expect(foreignBringers([{ owner_id: 1, is_private: 1 }, { is_private: true }], 1)).toEqual([]);
    for (const isPrivate of [1, true]) {
      const call = () => foreignBringers([{ owner_id: 2 }, { owner_id: 3, is_private: isPrivate }], 1);
      expect(call).toThrow(DomainError);
      expect(call).toThrow('A private item can only be created on your own list');
    }
  });
});

describe('refuseForeignHandover', () => {
  it('PACKING-HANDOVER-003: the owner, an unowned item and a Common item that stays Common may change hands', () => {
    expect(() => refuseForeignHandover({ is_private: 1, owner_id: 1 }, undefined, 2, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: 1 }, true, null, 1)).not.toThrow();
    // An unowned item may be claimed, also while making it private, and passed on as a Common item.
    expect(() => refuseForeignHandover({ is_private: 1, owner_id: null }, undefined, 1, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: null }, true, 1, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: null }, true, null, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: null }, undefined, 2, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 1, owner_id: null }, false, 2, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: 3 }, false, 2, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 1, owner_id: 3 }, true, null, 1)).not.toThrow();
  });

  it('PACKING-HANDOVER-004: someone else may neither hand over a private item nor make one private while handing it over', () => {
    expect(() => refuseForeignHandover({ is_private: 1, owner_id: 3 }, undefined, 2, 1)).toThrow(
      'Only the owner can hand over a private item',
    );
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: 3 }, true, 2, 1)).toThrow(
      'Only the owner can hand over a private item',
    );
  });

  it('PACKING-HANDOVER-005: an unowned item never lands restricted on the list of someone else', () => {
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: null }, true, 2, 1)).toThrow(
      'Only the owner can hand over a private item',
    );
    expect(() => refuseForeignHandover({ is_private: 1, owner_id: null }, undefined, 2, 1)).toThrow(
      'Only the owner can hand over a private item',
    );
  });

  it('PACKING-HANDOVER-006: only the owner may make their Common item private', () => {
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: 3 }, true, null, 1)).toThrow(
      'Only the owner can make an item private',
    );
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: 3 }, false, null, 1)).not.toThrow();
    expect(() => refuseForeignHandover({ is_private: 0, owner_id: 3 }, undefined, null, 1)).not.toThrow();
  });
});
