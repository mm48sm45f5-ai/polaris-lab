"""NYSE equity calendar in New York time. SPY and Cboe must also print the date."""
from datetime import date, datetime, time, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

NY = ZoneInfo("America/New_York")
DAY = timedelta(days=1)


def weekday(year: int, month: int, dow: int, nth: int) -> date:
    start = date(year, month, 1)
    return start + timedelta(days=(dow - start.weekday()) % 7 + 7 * (nth - 1))


def observed(day: date) -> date:
    return day + timedelta(days={5: -1, 6: 1}.get(day.weekday(), 0))


def easter(year: int) -> date:
    # Gregorian computus for Good Friday.
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month, index = divmod(h + l - 7 * m + 114, 31)
    return date(year, month, index + 1)


@lru_cache
def holidays(year: int) -> frozenset[date]:
    days = {
        date(year, 1, 1), weekday(year, 1, 0, 3), weekday(year, 2, 0, 3),
        easter(year) - 2*DAY, weekday(year, 6, 0, 1) - 7*DAY,
        observed(date(year, 7, 4)), weekday(year, 9, 0, 1),
        weekday(year, 11, 3, 4), observed(date(year, 12, 25)),
    }
    # NYSE does not observe a Saturday New Year on the previous Friday.
    if date(year, 1, 1).weekday() == 6:
        days.add(date(year, 1, 2))
    if year >= 2022:
        days.add(observed(date(year, 6, 19)))
    if year == 2025:
        days.add(date(2025, 1, 9))
    return frozenset(days)


def session_close(day: date) -> datetime | None:
    if day.weekday() >= 5 or day in holidays(day.year):
        return None
    early = day in {date(day.year, 7, 3), date(day.year, 12, 24),
                    weekday(day.year, 11, 3, 4) + DAY}
    return datetime.combine(day, time(13 if early else 16), NY)


def target_session(now: datetime | None = None) -> date:
    """Most recent session at least one hour past the regular close."""
    if now is not None and now.tzinfo is None:
        raise ValueError("Timezone-aware time required")
    current = (now or datetime.now(NY)).astimezone(NY)
    day = current.date()
    while True:
        close = session_close(day)
        if close and current >= close + timedelta(hours=1):
            return day
        day -= DAY
