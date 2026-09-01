import "reflect-metadata";
export const requiredMetadataKey = Symbol('required');
export const defaultValueMetadataKey = Symbol('defaultValue');
export const arrayItemTypeMetadataKey = Symbol('arrayItemType');
export const enumTypeMetadataKey = Symbol('enumType');
export const classMetadataKey = Symbol('classMetadata');
export const descriptionMetadataKey = Symbol('description');

type MyReflectType = { defineMetadata: (...a: any[]) => void, getMetadata: (...a: any[]) => any }

const MyReflect = Reflect ? Reflect : {
    defineMetadata: (...a: any[]) => { },
    getMetadata: (...a: any[]) => { },
}

export function ClassMetadata(target: any) {
    const properties = Object.getOwnPropertyNames(new target());

    properties.forEach(property => {
        (MyReflect as MyReflectType).defineMetadata(classMetadataKey, true, target.prototype, property);
    });
}

export function Required(target: any, propertyKey: string) {
    (MyReflect as MyReflectType).defineMetadata(requiredMetadataKey, true, target, propertyKey);
}

export function Unrequired(target: any, propertyKey: string) {
    (MyReflect as MyReflectType).defineMetadata(requiredMetadataKey, false, target, propertyKey);
}

export function DefaultValue(value: any) {
    return function (target: any, propertyKey: string) {
        (MyReflect as MyReflectType).defineMetadata(defaultValueMetadataKey, value, target, propertyKey);
    };
}

export function Description(value: any) {
    return function (target: any, propertyKey: string) {
        (MyReflect as MyReflectType).defineMetadata(descriptionMetadataKey, value, target, propertyKey);
    };
}

export function ArrayItemType(itemType: any) {
    return function (target: any, propertyKey: string) {
        (MyReflect as MyReflectType).defineMetadata(arrayItemTypeMetadataKey, itemType, target, propertyKey);
    };
}

export function EnumType(enumType: any) {
    return function (target: any, propertyKey: string) {
        (MyReflect as MyReflectType).defineMetadata(enumTypeMetadataKey, enumType, target, propertyKey);
    };
}

export function isRequired(target: any, propertyKey: string): boolean {
    return (MyReflect as MyReflectType).getMetadata(requiredMetadataKey, target, propertyKey) === true;
}

export function getDefaultValue(target: any, propertyKey: string): any {
    return (MyReflect as MyReflectType).getMetadata(defaultValueMetadataKey, target, propertyKey);
}

export function getDescription(target: any, propertyKey: string): any {
    return (MyReflect as MyReflectType).getMetadata(descriptionMetadataKey, target, propertyKey);
}

export function getType(target: any, propertyKey: string): any {
    return (MyReflect as MyReflectType).getMetadata('design:type', target, propertyKey);
}

export function getArrayItemType(target: any, propertyKey: string): any {
    return (MyReflect as MyReflectType).getMetadata(arrayItemTypeMetadataKey, target, propertyKey);
}

export function getEnumValues(target: any, propertyKey: string): any[] {
    return Object.values((MyReflect as MyReflectType).getMetadata(enumTypeMetadataKey, target, propertyKey)).filter(value => typeof value === 'string' || typeof value === 'number');
}