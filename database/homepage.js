const DEFAULT_HOMEPAGE = {
    fortuneWheelEnabled: true,
    slotMachineEnabled: true,
    winnersEnabled: false,
    winnerCount: 3,
    winnerHeading: "Yesterday's Top Winners",
    fireworksEnabled: true,
    fireworksDuration: 6,
    winners: []
};

function validateHomepage(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Invalid homepage settings");
    }

    const booleanFields = [
        "fortuneWheelEnabled",
        "slotMachineEnabled",
        "winnersEnabled",
        "fireworksEnabled"
    ];

    for (const field of booleanFields) {
        if (typeof value[field] !== "boolean") {
            throw new Error("Invalid setting: " + field);
        }
    }

    if (![3, 4].includes(value.winnerCount)) {
        throw new Error("Winner count must be 3 or 4");
    }

    if (
        typeof value.winnerHeading !== "string" ||
        !value.winnerHeading.trim() ||
        value.winnerHeading.length > 100
    ) {
        throw new Error("Invalid winner heading");
    }

    if (
        !Number.isInteger(value.fireworksDuration) ||
        value.fireworksDuration < 1 ||
        value.fireworksDuration > 10
    ) {
        throw new Error("Fireworks duration must be 1 to 10 seconds");
    }

    if (
        !Array.isArray(value.winners) ||
        value.winners.length > 4
    ) {
        throw new Error("Invalid winner list");
    }

    const winners = value.winners.map(winner => {
        if (
            !winner ||
            typeof winner.name !== "string" ||
            !winner.name.trim() ||
            winner.name.length > 60 ||
            /[\x00-\x1F\x7F<>]/.test(winner.name)
        ) {
            throw new Error("Invalid winner name");
        }

        if (
            typeof winner.amount !== "number" ||
            !Number.isFinite(winner.amount) ||
            winner.amount <= 0 ||
            winner.amount > 1000000 ||
            Math.abs(winner.amount * 100 -
                Math.round(winner.amount * 100)) > 0.000001
        ) {
            throw new Error("Invalid winner amount");
        }

        return {
            name: winner.name.trim(),
            amount: Math.round(winner.amount * 100) / 100
        };
    });

    if (value.winnersEnabled && winners.length < value.winnerCount) {
        throw new Error("Enter all required winners before enabling");
    }

    winners.sort((a, b) => b.amount - a.amount);

    return {
        fortuneWheelEnabled: value.fortuneWheelEnabled,
        slotMachineEnabled: value.slotMachineEnabled,
        winnersEnabled: value.winnersEnabled,
        winnerCount: value.winnerCount,
        winnerHeading: value.winnerHeading.trim(),
        fireworksEnabled: value.fireworksEnabled,
        fireworksDuration: value.fireworksDuration,
        winners
    };
}

module.exports = {
    DEFAULT_HOMEPAGE,
    validateHomepage
};
